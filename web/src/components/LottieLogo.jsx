import { useEffect, useRef } from 'react'
import lottie from 'lottie-web'

export default function LottieLogo({ size = 28, loop = false, replayOnHover = true }) {
  const containerRef = useRef(null)
  const animRef = useRef(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const anim = lottie.loadAnimation({
      container: el,
      renderer: 'svg',
      loop: loop && !reducedMotion,
      autoplay: !reducedMotion,
      path: '/assets/logo.json',
    })
    animRef.current = anim

    if (reducedMotion) {
      anim.addEventListener('DOMLoaded', () => {
        anim.goToAndStop(anim.totalFrames - 1, true)
      })
    }

    return () => {
      anim.destroy()
      animRef.current = null
    }
  }, [loop])

  const handleReplay = () => {
    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!reducedMotion && animRef.current) {
      animRef.current.goToAndPlay(0, true)
    }
  }

  return (
    <span
      ref={containerRef}
      aria-hidden="true"
      onMouseEnter={replayOnHover ? handleReplay : undefined}
      style={{ width: size, height: size, display: 'inline-block' }}
    />
  )
}
