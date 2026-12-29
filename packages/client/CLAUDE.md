# Client

- Use `serverNow()` for game time, never `Date.now()`.
- Place things in the scene with `scene/At.tsx`, or relative to `frame.own.position`. World coordinates are too large for the GPU.
- Custom shaders on objects in the scene need three's `logdepthbuf` chunks, or they are drawn at the wrong depth.
- Names over objects are HTML in `ui/Markers.tsx`, moved by `scene/markers.ts`.
- Build the interface from the parts in `ui/kit`, and use the colours and fonts of `kit.css`. No rounded corners.
- Every feature must work with touch and on a phone-sized screen.
