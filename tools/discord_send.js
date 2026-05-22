const { Tool } = require("../Tool")

const discord_send = new Tool("discord_send", async (agent, log, data) => {
    let disClient = agent.discord.oceanic

    let chan = await disClient.getChannel(data.channel_id)
    if (chan == null) throw new Error(`No such channel with the id: ${data.channel_id}`)

    await chan.createMessage({
        content: data.content
    })

    return {
        agentResponse: "You've messaged the channel successfully. No further action is needed for now."
    }
})
    .describe("Send a message to a discord text channel using its ID.")
    .param("channel_id", "string", true, "ID of the channel you're sending to.")
    .param("content", "string", true, "The text message to send.")

module.exports.discord_send = discord_send