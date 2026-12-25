import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'Privacy policy' };
export default function PrivacyPage() {
  return (<><h1>Privacy policy</h1><p>Velvet keeps data collection to what the product needs.</p><h2>What we store</h2><ul><li><strong>Accounts</strong> — email, display name and a hashed password, stored in our own database on Altare Postgres.</li><li><strong>Views</strong> — an anonymous visitor cookie used to count one view per post per day after at least five seconds of playback.</li><li><strong>Likes</strong> — the account and post linked when you like something.</li><li><strong>Session</strong> — a single secure cookie that keeps you signed in.</li></ul><h2>What we do not do</h2><p>We do not sell personal data and we do not run third-party advertising trackers on this site.</p><h2>Your choices</h2><p>You can request deletion of your account and its likes from the contact page.</p></>);
}
