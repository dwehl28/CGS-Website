import Image from "next/image";
import styles from "./CglLoading.module.css";

export default function CglLoading() {
  return (
    <div className={styles.loading} data-cgl-layout="editorial" role="status">
      <Image
        src="/cgl/cgl-logo-official.jpg"
        width={1914}
        height={816}
        sizes="(max-width: 500px) 64vw, 320px"
        alt=""
        loading="eager"
      />
      <strong>Crossodog Golf League</strong>
      <span className={styles.track} aria-hidden="true" />
      <span>Loading your league&hellip;</span>
    </div>
  );
}
