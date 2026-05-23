const { Client } = require("oceanic.js")
const { AgentEvent } = require("./AgentEvent")

class DiscordClient {
    oceanic
    agent

    constructor(token, agent) {
        if (token == null) throw new Error("Discord client requires a token")

        this.agent = agent

        let { promise, resolve, reject } = Promise.withResolvers()

        this.oceanic = new Client({ auth: `Bot ${token}`, gateway: { intents: ["GUILD_MESSAGES", "MESSAGE_CONTENT", "GUILDS", "DIRECT_MESSAGES"] } })

        this.oceanic.on("ready", async () => {
            this.agent.logMeta(`discord user ready: ${this.oceanic.user.tag}`)
            resolve(this)
        })

        this.oceanic.on("messageCreate", async (msg) => {
            if (msg.author.id == this.oceanic.user.id) return

            this.agent.enqueue(new DiscordMessageEvent(msg), 2_500)
        })

        this.oceanic.connect()

        return promise
    }
}

class DiscordMessageEvent extends AgentEvent {
    message

    serialize() {
        let final = ""

        final += `Discord message from @${this.message.author.globalName ?? this.message.author.username} (ID ${this.message.author.id}) `

        if (this.message.inDirectMessageChannel()) {
            final += `in direct message`
        } else {
            final += `in channel #${this.message.channel.name} (ID ${this.message.channel.id})`
        }
        final += ":\n"

        final += this.message.content

        return final
    }

    getLogMessage() {
        let final = ""

        final += `Discord message from @${this.message.author.globalName ?? this.message.author.username} `

        if (this.message.inDirectMessageChannel()) {
            final += `in direct message`
        } else {
            final += `in channel #${this.message.channel.name} (ID ${this.message.channel.id})`
        }

        return final
    }

    constructor(msg) {
        super()
        this.message = msg
    }
}

module.exports.DiscordClient = DiscordClient