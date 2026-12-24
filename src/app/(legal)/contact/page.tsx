import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'Contact' };
export default function ContactPage() {
  return (<><h1>Contact</h1><p>For content removal, corrections or account questions, reach the operators through the admin console of this deployment.</p><h2>Content removal</h2><p>Include the Velvet URL of the listing and a description of your rights. We respond promptly.</p><h2>Report a broken player</h2><p>If a video does not play, it may have been removed by its publisher. Tell us the post URL and we will refresh the listing on the next scrape.</p></>);
}
