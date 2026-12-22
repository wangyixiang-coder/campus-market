// Only Render sets RENDER=true. A local production build still binds to loopback.
export const onRender = process.env.RENDER === 'true'
export const bindAddress = onRender && process.env.CAMPUS_BIND !== '127.0.0.1' ? '0.0.0.0' : '127.0.0.1'
export function publicUrl(){
  return process.env.CAMPUS_PUBLIC_URL || (onRender ? process.env.RENDER_EXTERNAL_URL : undefined)
}
