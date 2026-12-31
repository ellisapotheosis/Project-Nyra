"use client";

import { useEffect, useRef, type PointerEvent, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";

const MARGIN = 44;
const VERTEX_SHADER = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0, 0.0, 1.0); }`;
const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 size, hand;
uniform float ratio, lamp, split, press, power;
out vec4 color;
float bell(float x) { return exp(-x * x); }
void main() {
  vec2 p = (vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / ratio - .5 * size / ratio);
  vec2 glass = .5 * size / ratio - ${MARGIN}.0;
  float r = glass.y, flat_ = max(glass.x - r, 1.0);
  float depth = r - length(p - vec2(clamp(p.x, -flat_, flat_), 0.0));
  float curve = pow(clamp(1.0 - depth / max(r, 1.0), 0.0, 1.0), 2.5);
  vec2 pull = p - hand; float near = exp(-dot(pull,pull)/700.0)*press;
  vec2 seen = (p - pull * near * .8) / max(r, 1.0);
  vec3 indigo = vec3(.25,.22,.95), violet = vec3(.62,.25,.96);
  vec3 light = vec3(0.0), spill = vec3(0.0);
  for (float i=0.0; i<20.0; i++) {
    float wave=i/19.0, bend=(wave-.5)*(.5+split);
    vec3 tint=mix(indigo,violet,wave);
    float a=seen.y-.68*sin(seen.x*.62-lamp+.5+bend*.32)-bend*.07;
    float b=seen.y+.62*cos(seen.x*.45-lamp+bend*.4)-bend*.1;
    float thin=.0042+.003*split;
    light += tint * thin/(a*a+thin) * (.08+1.4*bell((p.x-glass.x*cos(lamp-2.2))/50.0));
    light += tint * .6*thin/(b*b+thin*1.2) * bell((p.x+glass.x*cos(lamp-2.2)*.8)/40.0);
    vec2 q=p-vec2(bend*30.0, r+5.0); q.y += q.x*q.x/300.0-bend*7.0;
    spill += tint*(exp(-q.x*q.x/520.0-q.y*q.y/60.0)+.5*exp(-q.x*q.x/1500.0-q.y*q.y/220.0));
  }
  light=1.0-exp(-light*2.5*power); spill=(1.0-exp(-spill*1.35*power))*vec3(.5,.45,1.0);
  float up=smoothstep(r,-r,p.y); vec3 body=mix(vec3(.01,.008,.025),vec3(.08,.06,.18),up*up*.7+curve*.25);
  body += near*vec3(.18,.15,.36); body += (1.0-body)*light;
  float edge=smoothstep(-.5,.5,depth); color=mix(vec4(spill, max(max(spill.r,spill.g),spill.b)), vec4(body,1.0), edge);
}`;

export function IndigoDispersionButton({
  children = "Explore",
  onClick,
  className = "",
}: {
  children?: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const state = useRef({ hand: [0, 0], lamp: 0.9, pressed: 0, kick: 0 });

  useEffect(() => {
    const node = canvas.current;
    const gl = node?.getContext("webgl2");
    if (!node || !gl) return;
    const program = gl.createProgram();
    if (!program) return;
    const shaders = [
      [gl.VERTEX_SHADER, VERTEX_SHADER],
      [gl.FRAGMENT_SHADER, FRAGMENT_SHADER],
    ] as const;
    for (const [type, source] of shaders) {
      const shader = gl.createShader(type);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    gl.useProgram(program);
    const uniform = (name: string) => gl.getUniformLocation(program, name);
    const size = uniform("size"),
      hand = uniform("hand");
    const ratio = uniform("ratio"),
      lamp = uniform("lamp"),
      split = uniform("split"),
      press = uniform("press"),
      power = uniform("power");
    let frame = 0,
      last = performance.now(),
      active = true;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const draw = (now: number) => {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      const current = state.current;
      current.lamp += (current.kick - current.lamp * 0.04) * dt;
      current.kick *= Math.max(0, 1 - dt * 12);
      const dpr = Math.min(window.devicePixelRatio || 1, 2),
        width = Math.round(node.clientWidth * dpr),
        height = Math.round(node.clientHeight * dpr);
      if (node.width !== width) node.width = width;
      if (node.height !== height) node.height = height;
      gl.viewport(0, 0, width, height);
      gl.uniform2f(size, width, height);
      gl.uniform2f(hand, current.hand[0], current.hand[1]);
      gl.uniform1f(ratio, dpr);
      gl.uniform1f(lamp, current.lamp);
      gl.uniform1f(split, 0.45);
      gl.uniform1f(press, current.pressed);
      gl.uniform1f(power, 0.85);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      node.dataset.ready = "";
      if (label.current)
        label.current.style.filter =
          current.kick > 0.1
            ? "drop-shadow(2px 0 rgba(139,92,246,.8)) drop-shadow(-2px 0 rgba(79,70,229,.8))"
            : "";
      if (active && !reduced) frame = requestAnimationFrame(draw);
    };
    const observer = new IntersectionObserver(([entry]) => {
      active = !!entry?.isIntersecting;
      cancelAnimationFrame(frame);
      if (active) frame = requestAnimationFrame(draw);
    });
    observer.observe(node);
    frame = requestAnimationFrame(draw);
    return () => {
      active = false;
      observer.disconnect();
      cancelAnimationFrame(frame);
      gl.deleteProgram(program);
    };
  }, []);

  const pointer = (
    event: PointerEvent<HTMLButtonElement>,
    pressed?: number
  ) => {
    const box = event.currentTarget.getBoundingClientRect(),
      current = state.current;
    current.hand = [
      event.clientX - box.left - box.width / 2,
      event.clientY - box.top - box.height / 2,
    ];
    if (pressed !== undefined) current.pressed = pressed;
  };
  return (
    <button
      type="button"
      onPointerMove={pointer}
      onPointerDown={(e) => pointer(e, 1)}
      onPointerUp={(e) => pointer(e, 0)}
      onPointerCancel={(e) => pointer(e, 0)}
      onPointerLeave={(e) => pointer(e, 0)}
      onClick={() => {
        state.current.kick += 6;
        onClick?.();
      }}
      className={`group relative isolate inline-flex h-14 w-[190px] max-w-full items-center justify-center rounded-full border-0 p-0 text-white transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-400 active:scale-[.97] ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-px -z-10 overflow-hidden rounded-full bg-[linear-gradient(#121024,#05050a_65%)]"
      >
        <canvas
          ref={canvas}
          className="peer absolute max-w-none"
          style={{
            inset: -MARGIN - 1,
            width: `calc(100% + ${2 * MARGIN + 2}px)`,
            height: `calc(100% + ${2 * MARGIN + 2}px)`,
          }}
        />
        <span className="absolute -inset-px rounded-full shadow-[inset_0_2px_2px_-1px_#fff,inset_10px_5px_8px_-7px_#a855f7,inset_-10px_-5px_8px_-7px_#4f46e5,inset_0_0_0_1px_#ffffff33,0_10px_18px_-6px_#4338ca99] peer-data-ready:hidden" />
      </span>
      <span
        ref={label}
        className="flex items-center gap-1.5 text-base font-semibold tracking-[-.015em]"
      >
        {children}
        <ArrowUpRight
          aria-hidden="true"
          className="transition-transform duration-200 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
          strokeWidth={2.4}
        />
      </span>
    </button>
  );
}
