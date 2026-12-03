import type { Metadata } from "next";
import { PublicHomePage } from "@/components/home";

export const metadata: Metadata = {
  title: "Industrial Auctions & Procurement",
  description:
    "Browse industrial auctions, create lots, manage bidder participation and bid online.",
};

export default function Home() {
  return <PublicHomePage />;
}
