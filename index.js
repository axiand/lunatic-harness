const fs = require("fs")
const { join } = require("path")
const chalk = require("chalk")

const { Tool } = require("./Tool")
const { DiscordClient } = require("./discord")

require("dotenv").config({ quiet: true })

function isLikelyLocalhost(domain) {
    return domain == "localhost" || domain == "127.0.0.1" || domain.startsWith("192.")
}

class Agent {
    model = ""
    systemPrompt = ""
    apiBase = ""

    tokenUsage = 0
    turnHistory = []
    pendingEvents = []

    tools = []
    toolMap = {}

    busy = false
    busyPromises = []
    timeoutAt = -1
    timeoutExp = 1
    inboxTimeout = null

    discord = null

    async enqueue(event, timeout) {
        if (this.busy) {
            let { promise, resolve } = Promise.withResolvers()
            this.busyPromises.push(resolve)
            await promise
        }

        this.pendingEvents.push(event)

        if (this.timeoutAt < 1) this.timeoutAt = Date.now()

        this.timeoutAt += timeout * this.timeoutExp
        this.timeoutExp -= 0.12
        if (this.timeoutExp < 0) this.timeoutExp = 0

        if (this.inboxTimeout != null) clearTimeout(this.inboxTimeout)

        let dt = this.timeoutAt - Date.now()
        this.logMeta(`scheduled an event; new timeout is ${dt}ms from now: ${event.getLogMessage()}`)

        this.inboxTimeout = setTimeout(() => {
            this.processAssistantTurn()
        }, dt)
    }

    getUserTurnPrompt() {
        let final = ""

        final += `A new batch of events has arrived. It is up to you what to do with these events. ` +
            `Remember to use the appropriate tools to respond, otherwise your response won't be seen.\n`

        final += `The events are:\n\n`

        this.logMeta(`submitting ${this.pendingEvents.length} events`)
        while (this.pendingEvents.length > 0) {
            let eve = this.pendingEvents.shift()

            if ("serialize" in eve) {
                final += eve.serialize()
                final += "\n\n"
            }
        }

        return final
    }

    async processAssistantTurn() {
        if (this.busy) return

        let done = false
        this.busy = true

        if (this.pendingEvents.length > 0) {
            let userPrompt = this.getUserTurnPrompt()
            console.log(chalk.blueBright(`user:\n`, userPrompt))
            this.addTurn("user", userPrompt)
        }

        while (!done) {
            this.logMeta("submitting user turn to agent")

            let apiResp = await fetch(`${this.apiBase}/v1/chat/completions`, {
                method: "POST",
                body: JSON.stringify({
                    model: this.modelId,
                    messages: this.turnHistory,
                    tools: this.tools
                })
            })

            let respData = await apiResp.json()
            this.tokenUsage += respData.usage.total_tokens
            this.logAssistantTurn(respData)
            this.addTurn("assistant",
                respData.choices[0].message.content || respData.choices[0].message.reasoning_content
            )

            let batchIdx = this.turnHistory.findIndex((t) => { return t.role == "user" && !t.acknowledged })
            if (batchIdx > -1) {
                this.turnHistory[batchIdx].content += "These events have been acknowledged and acted upon by you. No further action is needed."
                this.turnHistory[batchIdx].acknowledged = true
            }

            if (process.env["DEBUG_LOG_TURN_HISTORY"]) {
                console.log(JSON.stringify(this.turnHistory, null, 4))
            }

            let toolCalls = respData.choices[0].message.tool_calls
            if (toolCalls != null && toolCalls.length > 0) {
                this.logMeta(`agent response contains ${toolCalls.length} tool calls. processing them now`)

                for (let call of toolCalls) {
                    let tool = this.toolMap[call.function.name]
                    let args
                    try {
                        args = JSON.parse(call.function.arguments)
                        this.logMeta(`processing tool call ${this.prettyPrintToolCall(call.function.name, args)}`)

                        if (this.toolMap[call.function.name] == null) {
                            this.logMeta(`agent tried to call a tool that doesn't exist: ${call.function.name}. it will be notified of this.`)
                            throw new Error(`No such tool exists: ${call.function.name}`)
                        }

                        let toolResp = await this.toolMap[call.function.name].resolver(
                            this,
                            (...data) => { this.logTool(call.function.name, ...data) },
                            args
                        )
                        this.addTurn("tool", toolResp.agentResponse, call.id)
                    } catch (e) {
                        this.logMeta(`the agent failed to call a tool ${call.function.name} because ${e}. it will be notified of this.`)
                        console.log(e)
                        this.addTurn("tool", `The tool call failed because: ${e}`, call.id)
                    }
                }

                this.logMeta(`all tool calls done. following up with the agent now`)
            } else {
                done = true
            }
        }

        this.timeoutAt = -1
        this.timeoutExp = 1

        while (this.busyPromises.length > 0) {
            this.busyPromises[0]()
            this.busyPromises.shift()
        }

        this.busy = false
    }

    logAssistantTurn(data) {
        this.logMeta(
            `finished assistant turn with ${data.usage.total_tokens} tokens used` +
            ` (${data.usage.prompt_tokens} prompt, ${data.usage.completion_tokens} completion)` +
            ` @ ${data.timings.predicted_per_second.toPrecision(3)} tok/s`
        )

        let msg = data.choices[0].message
        console.log(chalk.magentaBright("agent reasoning:\n", msg.reasoning_content))
        console.log(chalk.greenBright("agent:\n", msg.content))
    }

    logMeta(...data) {
        console.log(chalk.yellowBright(`[${new Date(Date.now()).toLocaleTimeString("en-US", { hour12: false })}]`, ...data))
    }

    logTool(name, ...data) {
        console.log(chalk.cyanBright(`[${new Date(Date.now()).toLocaleTimeString("en-US", { hour12: false })}] [tool ${name}]`, ...data))
    }

    prettyPrintToolCall(name, args) {
        let final = ""

        final += `${name}(`
        // tool_call(arg1="Arg", arg2="Some long argum...", arg3=1234)
        for (let arg of Object.entries(args)) {
            final += `${arg[0]}=`
            if (typeof arg[1] == "string") {
                final += arg[1].length > 32 ? `"${arg[1].slice(0, 32)}..."` : `"${arg[1]}"`
            } else {
                final += `${arg[1]}`
            }
            final += `, `
        }
        final += `)`
        final = final.replace(", )", ")")

        return final
    }

    addTurn(role, content, toolCall = null) {
        let turn = {
            role: role,
            content: content
        }

        if (toolCall != null) turn.tool_call_id = toolCall
        this.turnHistory.push(turn)
    }

    getAgentApiBaseUrl() {
        if (process.env["LLAMA_SERVER_DOMAIN"] == null) throw new Error("Must provide an api endpoint base url in the LLAMA_SERVER_DOMAIN env var, for example 127.0.0.1 or my.site.com")

        this.apiBase =
            `http${!isLikelyLocalhost(process.env["LLAMA_SERVER_DOMAIN"]) || process.env["LLAMA_SERVER_HTTPS"] ? "s" : ""}://` +
            `${process.env["LLAMA_SERVER_DOMAIN"]}` +
            `${process.env["LLAMA_SERVER_PORT"] != null ? `:${process.env["LLAMA_SERVER_PORT"]}` : ""}`
    }

    getSystemPrompt() {
        let sysp = fs.readFileSync(join(__dirname, "/system-prompt.txt"), "utf8")

        let disUser = this.discord.oceanic.user
        sysp = sysp.replace("{discord_name}", `${disUser.username} (ID ${disUser.id})`)
        sysp = sysp.replace("{platform}", `${process.platform} ${process.arch}`)

        this.addTurn("system", sysp)
        console.log(chalk.gray("system prompt:\n", sysp))
        this.systemPrompt = sysp
    }

    async init() {
        this.discord = await new DiscordClient(process.env["DISCORD_TOKEN"], this)

        this.getSystemPrompt()

        this.processAssistantTurn()
    }

    constructor(modelId) {
        this.model = modelId

        this.getAgentApiBaseUrl()

        let toolFiles = fs.readdirSync(join(__dirname, "/tools"), { withFileTypes: true })
        for (let toolFile of toolFiles) {
            let toolChain = require(join(toolFile.parentPath, toolFile.name))
            for (let toolDef of Object.values(toolChain)) {
                if (toolDef.constructor == Tool) {
                    this.tools.push({
                        type: "function",
                        function: toolDef,
                        resolver: toolDef.resolver
                    })

                    this.toolMap[toolDef.name] = toolDef
                } else {
                    this.logMeta(`found something that isn't a tool in the toolchain ${toolFile.name}: `, toolDef)
                }
            }
        }

        this.init()

        return this
    }
}

if (process.env["LLAMA_MODEL"] == null) throw new Error("Must supply a model name in the LLAMA_MODEL environment variable")
let ag = new Agent(process.env["LLAMA_MODEL"])