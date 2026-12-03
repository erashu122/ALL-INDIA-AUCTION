import { AuctionDiscoverySection } from "./auction-discovery-section";
import { HomeHero } from "./home-hero";
import { HowItWorksSection } from "./how-it-works-section";
import { RoleEntrySection } from "./role-entry-section";

export function PublicHomePage() {
  return (
    <main>
      <HomeHero />
      <AuctionDiscoverySection />
      <RoleEntrySection />
      <HowItWorksSection />
    </main>
  );
}
