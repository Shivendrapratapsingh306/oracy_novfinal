"use client";

import { useEffect, useRef, useState } from "react";
import { isScrolling } from "@/lib/perf";

const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
// Slow, domain-warped colour clouds in very light blues. Kept pale so dark text always stays readable.
const FRAG = `precision mediump float;
uniform vec2 r;uniform float t;uniform float d;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*n(p);p*=2.02;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/r.xy;uv.x*=r.x/r.y;
  vec2 q=vec2(fbm(uv*1.4+t*.035),fbm(uv*1.4+vec2(5.2,1.3)-t*.03));
  float f=fbm(uv*1.2+2.2*q+vec2(t*.02,-t*.015));
  vec3 base=vec3(.945,.905,.84);
  vec3 sky=vec3(.915,.865,.79);
  vec3 cobalt=vec3(.76,.80,.86);
  vec3 c=mix(base,sky,smoothstep(.25,.7,f));
  c=mix(c,cobalt,smoothstep(.55,.95,f)*.55);
  vec3 dk=mix(vec3(.060,.088,.150),vec3(.145,.205,.31),smoothstep(.3,.95,f)*.8);
  gl_FragColor=vec4(mix(c,dk,d),1.);
}`;

/** A slow, live gradient behind the whole site, like a soft looping video. Paused when hidden, static for reduced motion. */
export function LiveBackground({ still = false }: { still?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // If the GPU drops the WebGL context, the browser paints the canvas white with a sad-face icon.
  // Hide it then, so the page shows the normal theme colour (var(--paper)) instead.
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduce = still || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const lost = (e: Event) => { e.preventDefault(); setFailed(true); };
    canvas.addEventListener("webglcontextlost", lost);
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl || gl.isContextLost()) { setFailed(true); return () => canvas.removeEventListener("webglcontextlost", lost); }
    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const program = vs && fs ? gl.createProgram() : null;
    if (program) { gl.attachShader(program, vs!); gl.attachShader(program, fs!); gl.linkProgram(program); }
    if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFailed(true);
      return () => canvas.removeEventListener("webglcontextlost", lost);
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uDark = gl.getUniformLocation(program, "d");
    const uRes = gl.getUniformLocation(program, "r"), uTime = gl.getUniformLocation(program, "t");

    let drawStill: (() => void) | null = null;
    const resize = () => {
      const scale = 0.3; // low resolution is plenty for soft clouds and keeps it cheap
      canvas.width = Math.max(2, Math.round(window.innerWidth * scale));
      canvas.height = Math.max(2, Math.round(window.innerHeight * scale));
      gl.viewport(0, 0, canvas.width, canvas.height);
      if (drawStill) drawStill(); // resizing clears the canvas: the still version must draw itself again
    };
    resize();
    window.addEventListener("resize", resize);

    let frame = 0, last = 0;
    const draw = (now: number) => {
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, now / 1000);
      gl.uniform1f(uDark, document.documentElement.dataset.theme === "dark" ? 1 : 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now - last < 42 || isScrolling()) return; // about 24 frames per second, and none while scrolling
      last = now;
      draw(now);
    };
    if (reduce) { drawStill = () => draw(4000); draw(4000); } else frame = requestAnimationFrame(loop);
    const visibility = () => {
      cancelAnimationFrame(frame);
      if (!document.hidden && !reduce) frame = requestAnimationFrame(loop);
    };
    document.addEventListener("visibilitychange", visibility);
    const redraw = () => { if (reduce) draw(4000); };
    window.addEventListener("themechange", redraw);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("themechange", redraw);
      canvas.removeEventListener("webglcontextlost", lost);
      gl.getExtension("WEBGL_lose_context")?.loseContext(); // safe: BackgroundFx gives each mode its own canvas (key)
    };
  }, [still]);

  if (failed) return null;
  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-30 h-full w-full bg-paper" />;
}
