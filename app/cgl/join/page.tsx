import CglGuestCheckout from "@/components/cgl/CglGuestCheckout";
import CglMemberPortal from "@/components/cgl/CglMemberPortal";

export default async function CglJoin({ searchParams }: {
  searchParams: Promise<{ checkout?: string }>;
}) {
  const { checkout } = await searchParams;
  return checkout ? <CglGuestCheckout /> : <CglMemberPortal join />;
}
