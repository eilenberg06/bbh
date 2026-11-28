import Link from "next/link";

export default function Mark() {
  return (
    <Link href="/" className="flex items-center gap-2 text-[13px] font-medium text-ink" aria-label="Brand Onboarding home">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
        <rect x="1" y="1" width="6" height="6" rx="1.5" fill="#161616" />
        <rect x="9" y="1" width="6" height="6" rx="3" fill="#bdbdbd" />
        <rect x="1" y="9" width="14" height="6" rx="1.5" fill="#dcdcdc" />
      </svg>
    </Link>
  );
}
