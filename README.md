## lunatic harness

Quick and dirty, dead-simple (WIP) agent harness that connects to discord.

### Prerequisites

- [llama.cpp](https://github.com/ggml-org/llama.cpp) server with a compatible model (or, theoretically, anything openAI-compatible)
- Node.JS (or anything compatible with node libraries)
- Dependencies (`npm i`)
- A [Discord client](https://discord.com/developers/applications/)

### Configuration

Environment variables (supports `.env` file)
- `DISCORD_TOKEN` - Token of your discord bot application
- `LLAMA_SERVER_DOMAIN` - Domain of the inference server, e.g. `127.0.0.1`, `localhost`, `api.example.com`
- `LLAMA_SERVER_PORT` - Port of the inference server (optional)
- `LLAMA_SERVER_HTTPS` - If present with a truthy value, force HTTPS. Otherwise it will be decided automatically. (localhost domains use http, anything else uses https)
- `LLAMA_MODEL` - Model to use for inference
- - Development/debugging
- - `DEBUG_LOG_TURN_HISTORY` - Whether to output the current turn history to console on each assistant turn.

Files
- `system-prompt.txt` - System prompt for the model
- - Placeholders
- - `{platform}` - Host platform and architecture
- - `{discord_name}` - Discord client username/ID

### Running

- `node index.js`