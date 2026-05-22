const { Tool } = require("../Tool")

const console_log = new Tool("console_log", (agent, log, data) => {
    log(data.content)

    return {
        agentResponse: "The console log was successful."
    }
})
    .describe("Log a message to the console.")
    .param("content", "string", true, "The message to be logged.")

module.exports.console_log = console_log