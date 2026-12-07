export default function Header() {
  return (
    <header className="site-header">
      <div className="site-header-inner">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="logo"
          src="/logo.png"
          alt="International Aviation Technical College at Riyadh, operated by ARX"
          width={212}
          height={96}
        />
        <div className="product">
          <span className="product-name">Assessment Results</span>
          <span className="product-tag">Prototype</span>
        </div>
      </div>
    </header>
  )
}
