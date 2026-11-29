export default function LottieLogo({ size = 26 }) {
  return (
    <img
      src="/assets/logo.png"
      alt=""
      aria-hidden="true"
      className="brand-logo-img"
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        display: 'block',
      }}
    />
  )
}
