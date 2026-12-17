interface BrandMarkProps {
  size?: number;
}

export function BrandMark({ size = 32 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="36" height="36" rx="10" fill="#0052CC" />
      <path
        d="M8.5 24.5V11.5L14.5 18.5L20.5 11.5V24.5"
        stroke="#FFFFFF"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M24.5 15.5C26.2 16.9 26.2 19.6 24.5 21"
        stroke="#60A5FA"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M27.8 12.8C30.8 15.6 30.8 20.9 27.8 23.7"
        stroke="#93C5FD"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}
