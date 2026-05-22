class Tool {
    name = ""
    description = ""
    parameters = {
        type: "object",
        required: [],
        properties: {}
    }

    describe(content) {
        this.description = content

        return this
    }

    param(name, type, required, description) {
        this.parameters.properties[name] = {
            type: type,
            description: description
        }

        if (required) this.parameters.required.push(name)

        return this
    }

    constructor(name, resolver) {
        this.name = name
        this.resolver = resolver

        return this
    }
}

module.exports.Tool = Tool