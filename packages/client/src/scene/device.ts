/** True when the browser draws WebGL on the CPU: no usable GPU, a remote desktop, or a CI machine. */
export const SOFTWARE_RENDERING = detectSoftwareRendering();

function detectSoftwareRendering(): boolean {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl?.getExtension("WEBGL_debug_renderer_info");
  const renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  // Browsers limit the number of live contexts.
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return /swiftshader|llvmpipe|softpipe|basic render/i.test(renderer);
}
