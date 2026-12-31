import type { Metadata } from 'next';
export const metadata: Metadata = { title: 'About' };
export default function AboutPage() {
  return (<><h1>About Velvet</h1><p>Velvet is a nocturnal index of adult video houses. Each house — VideoCelebs, ENF CMNF and the sites we add next — gets its own page inside Velvet where only that site’s posts appear.</p><h2>How it works</h2><p>Every 24 hours a cloud scraper refreshes each house’s latest posts: titles, descriptions, categories, thumbnails and the embedded video players. Nothing is re-hosted — the player streams straight from the publisher’s CDN.</p><h2>What we count</h2><p>A view counts once per visitor per day, only after five seconds of actual playback. Likes are only accepted from signed-in members.</p></>);
}
