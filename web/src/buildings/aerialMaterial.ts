import { ShaderMaterial, UniformsLib, UniformsUtils, type Texture } from 'three'

const SATURATION = 0.8
const WASH = 0.05
const SHADOW_LIFT = 1.7
const HIGHLIGHT_CEILING = 0.8
const WASH_COLOR = [0.5, 0.52, 0.48]
const SOLID_SHARE = 0.55

const vertexShader = /* glsl */ `
  #include <fog_pars_vertex>
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`

const fragmentShader = /* glsl */ `
  #include <fog_pars_fragment>
  uniform sampler2D photo;
  uniform float saturation;
  uniform float wash;
  uniform float shadowLift;
  uniform float ceiling;
  uniform vec3 washColor;
  uniform float solidShare;
  varying vec2 vUv;

  void main() {
    vec3 color = texture2D(photo, vUv).rgb;
    float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
    vec3 muted = mix(vec3(luma), color, saturation);
    vec3 lifted = ceiling * muted * shadowLift / (1.0 + muted * (shadowLift - 1.0));
    vec3 washed = mix(lifted, washColor, wash);
    float fromCenter = length(vUv - 0.5) * 2.0;
    gl_FragColor = vec4(washed, 1.0 - smoothstep(solidShare, 1.0, fromCenter));
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`

export function aerialMaterial(photo: Texture): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      photo: { value: photo },
      saturation: { value: SATURATION },
      wash: { value: WASH },
      shadowLift: { value: SHADOW_LIFT },
      ceiling: { value: HIGHLIGHT_CEILING },
      washColor: { value: WASH_COLOR },
      solidShare: { value: SOLID_SHARE },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    fog: true,
  })
}
