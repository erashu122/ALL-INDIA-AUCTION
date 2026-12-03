import Image from "next/image";
import { Container } from "@/components/ui";
import warehouse from "../../public/images/industrial-auction.webp";
import { CtaLink } from "./cta-link";

export function HomeHero() {
  return (
    <section className="py-8 sm:py-14 lg:py-16">
      <Container size="wide" className="grid items-center gap-8 sm:gap-10 lg:grid-cols-[0.9fr_1.1fr]">
        <div className="max-w-[38rem] py-2 sm:py-5">
          <p className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--color-brand-text)]">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
            B2B auctions and procurement
          </p>
          <h1 className="mt-5 text-[clamp(2.55rem,6vw,4.85rem)] leading-[1.02] font-bold tracking-[-0.065em] text-[var(--color-text)]">
            Industrial auctions, <span className="text-[var(--color-brand-text)]">made clear.</span>
          </h1>
          <p className="mt-5 max-w-[32rem] text-base leading-7 text-[var(--color-text-muted)] sm:text-lg">
            Buy, sell and source industrial materials and equipment through lot-wise bidding, from auction setup to declared results.
          </p>
          <div className="mt-7 flex flex-wrap gap-3 sm:mt-8">
            <CtaLink href="/auctions">Explore auctions</CtaLink>
            <CtaLink href="/client/auctions/create" variant="outline">Create an auction</CtaLink>
          </div>
        </div>
        <figure className="relative isolate aspect-[5/4] overflow-hidden rounded-2xl bg-[#0d2327] shadow-[var(--shadow-md)] sm:aspect-[3/2] lg:aspect-[1.28]">
          <Image src={warehouse} alt="Steel coils stored beneath an overhead crane in an industrial warehouse" fill preload
            placeholder="blur" sizes="(min-width: 1280px) 640px, (min-width: 1024px) 54vw, 95vw" className="object-cover" />
          <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-5 pb-5 pt-16 text-white sm:px-7 sm:pb-6">
            <span className="block text-base font-semibold">Industrial procurement</span>
            <span className="mt-1 block text-sm text-white/80">Materials, equipment and surplus inventory</span>
          </figcaption>
        </figure>
      </Container>
    </section>
  );
}
