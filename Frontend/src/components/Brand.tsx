import Link from "next/link";

interface BrandProps {
  href?: string;
  sub?: string;
  className?: string;
}

export function Brand({ href = "/", sub, className }: BrandProps) {
  const content = (
    <>
      <img
        className="brand-mark"
        src="/brand/emblem.svg"
        alt=""
        width={40}
        height={34}
        aria-hidden="true"
      />
      <span className="brand-word">
        <span className="brand-name">JanAawaz</span>
        {sub ? <span className="brand-sub">{sub}</span> : null}
      </span>
    </>
  );
  const cls = className ? `brand ${className}` : "brand";
  if (!href) return <span className={cls}>{content}</span>;
  return (
    <Link href={href} className={cls} aria-label="JanAawaz">
      {content}
    </Link>
  );
}
