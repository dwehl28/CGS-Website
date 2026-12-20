
import ReportHistory from "@/components/cgl/CglReportHistory";
export const metadata={title:"My round reports",robots:{index:false,follow:false},referrer:"no-referrer" as const};
export default function Page(){
  return <div style={{maxWidth:760,margin:"auto",padding:16}}><ReportHistory/></div>;
}
