// This optional link is separate from checkout. The signup form collects
// permission and verifies the subscriber's address by email.
export function PartyEmailSignup() {
  const url = process.env.NEXT_PUBLIC_COMMAND_MAIL_SIGNUP_URL;
  if (!url || !/^https:\/\/links\.news\.jumpingjaxllc\.com\/m\/join\/[a-f0-9]{64}$/.test(url)) {
    return null;
  }

  return (
    <aside className="mt-6 rounded-2xl border border-cyan-300/25 bg-cyan-300/5 p-4 text-left">
      <h3 className="text-sm font-bold text-white">Party ideas and special offers by email</h3>
      <p className="mt-2 text-sm leading-relaxed text-slate-200">
        This is optional and won’t affect your booking. To join, check the box on
        the signup form and confirm by email. You can unsubscribe anytime.
      </p>
      <a
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        referrerPolicy="no-referrer"
        className="mt-2 inline-flex min-h-11 items-center rounded-md text-sm font-bold text-cyan-200 underline underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-200"
      >
        Open email signup (new tab)
      </a>
    </aside>
  );
}
