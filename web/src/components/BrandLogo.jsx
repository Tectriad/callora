import { useEffect, useRef, useState } from 'react'
import lottie from 'lottie-web/build/player/lottie_light'
import { resolveAssetUrl } from '../utils/routing'

let logoDataPromise = null

function loadLogoData() {
  if (!logoDataPromise) {
    logoDataPromise = fetch(resolveAssetUrl('assets/logo.json')).then((res) => {
      if (!res.ok) throw new Error(`Failed to load logo.json: ${res.status}`)
      return res.json()
    })
  }
  return logoDataPromise
}

export default function BrandLogo({ size = 26 }) {
  const containerRef = useRef(null)
  const [lottieReady, setLottieReady] = useState(false)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return undefined

    let cancelled = false
    let anim = null

    const motionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')

    loadLogoData()
      .then((animationData) => {
        if (cancelled || !container) return

        const reduced = Boolean(motionQuery?.matches)
        const finalFrame = Math.max(0, (animationData.op || 60) - 1)

        anim = lottie.loadAnimation({
          container,
          renderer: 'svg',
          loop: false,
          autoplay: !reduced,
          animationData,
        })

        if (reduced) {
          anim.goToAndStop(finalFrame, true)
        }

        setLottieReady(true)
      })
      .catch(() => {
        // Keep static PNG fallback visible if Lottie JSON fails to load
      })

    return () => {
      cancelled = true
      if (anim) anim.destroy()
    }
  }, [])

  return (
    <span
      className="brand-logo-lottie"
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
        flexShrink: 0,
      }}
    >
      <span
        ref={containerRef}
        className="brand-logo-svg-host"
        style={{
          width: '100%',
          height: '100%',
          display: lottieReady ? 'block' : 'none',
        }}
      />
      {!lottieReady && (
        <img
          src={resolveAssetUrl('assets/logo.png')}
          alt=""
          className="brand-logo-img"
          style={{
            width: size,
            height: size,
            objectFit: 'contain',
            display: 'block',
          }}
        />
      )}
    </span>
  )
}
