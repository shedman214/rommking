// crt-rommking — a light CRT look for streamed retro games (rommking).
// Scanlines (one per source line), a soft RGB phosphor mask and a small
// brightness lift to make up for both. Single pass, cheap on any GPU.
// License: MIT.
#if defined(VERTEX)
#if __VERSION__ >= 130
#define COMPAT_VARYING out
#define COMPAT_ATTRIBUTE in
#else
#define COMPAT_VARYING varying
#define COMPAT_ATTRIBUTE attribute
#endif
COMPAT_ATTRIBUTE vec4 VertexCoord;
COMPAT_ATTRIBUTE vec4 TexCoord;
COMPAT_VARYING vec4 TEX0;
uniform mat4 MVPMatrix;
void main() {
    gl_Position = MVPMatrix * VertexCoord;
    TEX0.xy = TexCoord.xy;
}
#elif defined(FRAGMENT)
#if __VERSION__ >= 130
#define COMPAT_VARYING in
#define COMPAT_TEXTURE texture
out vec4 FragColor;
#else
#define COMPAT_VARYING varying
#define FragColor gl_FragColor
#define COMPAT_TEXTURE texture2D
#endif
#ifdef GL_ES
precision mediump float;
#endif
uniform sampler2D Texture;
uniform vec2 TextureSize;
uniform vec2 InputSize;
uniform vec2 OutputSize;
COMPAT_VARYING vec4 TEX0;
void main() {
    vec2 uv = TEX0.xy;
    vec3 col = COMPAT_TEXTURE(Texture, uv).rgb;
    // Scanline: brightest in the middle of each source line, darker at its edges.
    float line = fract(uv.y * TextureSize.y);
    float scan = mix(0.55, 1.0, 1.0 - abs(line - 0.5) * 2.0);
    // Phosphor mask: R, G, B stripes across output pixels.
    float m = mod(floor(gl_FragCoord.x), 3.0);
    vec3 mask = vec3(0.82);
    if (m < 0.5) mask.r = 1.0; else if (m < 1.5) mask.g = 1.0; else mask.b = 1.0;
    col = col * scan * mask * 1.30;
    FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
#endif
