import worklet from './pcm.js?worker&url'
import { api } from './save'

function wav(chunks, length) {
  const bytes = new Uint8Array(44 + length * 2)
  const view = new DataView(bytes.buffer)
  function put(offset, value) {
    view.setUint32(offset, value, true)
  }
  bytes.set(new TextEncoder().encode('RIFF    WAVEfmt '))
  put(4, bytes.length - 8)
  put(16, 16)
  put(20, 65537)
  put(24, 16000)
  put(28, 32000)
  put(32, 1048578)
  bytes.set(new TextEncoder().encode('data'), 36)
  put(40, length * 2)
  let pos = 44
  for (const chunk of chunks)
    for (const value of chunk) {
      view.setInt16(pos, Math.max(-1, Math.min(1, value)) * 32767, true)
      pos += 2
    }
  let raw = ''
  for (let i = 0; i < bytes.length; i += 8192)
    raw += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(raw)
}

export function record(partial, fail, attemptId, ready) {
  let stream,
    ctx,
    node,
    stopped = false,
    chunks = [],
    length = 0,
    quiet = 0,
    speech = false
  const parts = []
  const done = Promise.withResolvers()
  function send() {
    if (speech) {
      const index = parts.length
      const audio = wav(chunks, length)
      parts.push(
        api('transcribe', {
          audio,
          attemptId,
          segment: attemptId ? index : undefined,
        })
          .then((text) => {
            if (!stopped && text) partial(index, text)
            return text
          })
          .catch(() => {
            fail('transcription_error', 'Transcription failed. Check the connection and model.')
            return null
          }),
      )
    }
    chunks = []
    length = quiet = 0
    speech = false
  }
  function close() {
    stream?.getTracks().forEach((track) => track.stop())
    if (ctx && ctx.state !== 'closed') ctx.close()
  }
  async function start() {
    ctx = new AudioContext({ sampleRate: 16000, sinkId: { type: 'none' } })
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    if (stopped) return close()
    stream.getAudioTracks()[0].onended = () => fail('capture_error', 'Microphone disconnected.')
    await ctx.audioWorklet.addModule(worklet)
    if (stopped) return close()
    node = new AudioWorkletNode(ctx, 'recorder')
    node.port.onmessage = ({ data }) => {
      if (data === null) {
        send()
        close()
        done.resolve(Promise.all(parts))
        return
      }
      chunks.push(data)
      length += data.length
      if (data.some((x) => Math.abs(x) > 0.009)) {
        quiet = 0
        speech = true
      } else quiet += data.length
      if (length >= 256000 || (length > 32000 && quiet > 6400)) send()
    }
    ctx.createMediaStreamSource(stream).connect(node).connect(ctx.destination)
    await ctx.resume()
    if (!stopped) ready()
  }
  start().catch(() => {
    if (!stopped)
      fail('capture_error', 'Microphone unavailable. Allow access in a secure browser window.')
  })
  return async (cancel) => {
    stopped = true
    stream?.getTracks().forEach((track) => track.stop())
    if (cancel || !node) {
      close()
      return ''
    }
    node.port.postMessage('finish')
    const timeout = setTimeout(() => {
      close()
      done.reject(Error('Audio timed out.'))
    }, 46000)
    try {
      const result = await done.promise
      if (result.includes(null))
        throw Error('Transcription failed. Please repeat.')
      return result.filter(Boolean).join(' ')
    } finally {
      clearTimeout(timeout)
    }
  }
}
