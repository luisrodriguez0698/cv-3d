import LabNav from "@/components/lab/LabNav";

export default function LabLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <LabNav />
      {children}
    </>
  );
}
