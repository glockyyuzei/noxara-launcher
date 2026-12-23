#version 330
#extension GL_ARB_separate_shader_objects : require

uniform sampler2D InSampler;
uniform sampler2D LastSampler;

layout(location = 0) in vec2 texCoord;

layout(std140) uniform SamplerInfo {
    vec2 OutSize;
    vec2 InSize;
    vec2 LastSize;
};

layout(std140) uniform MotionConfig {
    float Keep;
};

layout(location = 0) out vec4 fragColor;

// Mixes the new picture with the one before. A picture that is still empty has no alpha and does not count.
void main() {
    vec4 last = texture(LastSampler, texCoord);
    fragColor = vec4(mix(texture(InSampler, texCoord).rgb, last.rgb, Keep * last.a), 1.0);
}
