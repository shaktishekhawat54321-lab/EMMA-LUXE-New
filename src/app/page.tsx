import Navbar from "@/components/Navbar";
import Hero from "@/components/Hero";
import BrandStatement from "@/components/BrandStatement";
import Collections from "@/components/Collections";
import WhyEmmaLuxe from "@/components/WhyEmmaLuxe";
import FeaturedPieces from "@/components/FeaturedPieces";
import ShowroomVisit from "@/components/ShowroomVisit";
import BookingForm from "@/components/BookingForm";
import Testimonials from "@/components/Testimonials";
import InstagramStrip from "@/components/InstagramStrip";
import Footer from "@/components/Footer";
import ScrollProgress from "@/components/ScrollProgress";

export default function Home() {
  return (
    <>
      <ScrollProgress />
      <Navbar />
      <main>
        <Hero />
        <BrandStatement />
        <Collections />
        <WhyEmmaLuxe />
        <FeaturedPieces />
        <ShowroomVisit />

        <section id="book-a-visit" className="bg-ivory py-28 sm:py-36">
          <div className="container-luxe">
            <div className="mx-auto mb-16 max-w-2xl text-center">
              <p className="eyebrow mb-4">Book A Showroom Visit</p>
              <h2 className="font-serif text-4xl text-espresso sm:text-5xl">
                Reserve Your Private Viewing
              </h2>
              <p className="mt-5 font-sans text-base text-espresso/60">
                Share a few details and our design consultant will confirm a
                time that suits you.
              </p>
            </div>
            <div className="mx-auto max-w-3xl">
              <BookingForm />
            </div>
          </div>
        </section>

        <Testimonials />
        <InstagramStrip />
      </main>
      <Footer />
    </>
  );
}
