import type { Route } from "./+types/route";
import { redirect } from "react-router";
import styles from "./styles.module.css";

// The app's public URL. Opened from the Shopify admin it carries ?shop=, so go straight into the
// app (Shopify handles install and login). There's deliberately no "enter your shop domain" form:
// the App Store requires installs to start from a Shopify surface.
export const loader = async ({ request }: Route.LoaderArgs) => {
  const url = new URL(request.url);
  if (url.searchParams.get("shop")) {
    throw redirect(`/app?${url.searchParams.toString()}`);
  }
  return null;
};

export default function App() {
  return (
    <div className={styles.index}>
      <div className={styles.content}>
        <h1 className={styles.heading}>Boostify</h1>
        <p className={styles.text}>
          Turn more visitors into buyers. Install Boostify from the Shopify App Store, then
          open it from your Shopify admin.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Bundles and recommendations</strong>. Frequently bought together boxes with a
            real checkout discount, and suggestions in the cart.
          </li>
          <li>
            <strong>Free shipping progress</strong>. Show customers how close they are to free
            shipping or a gift.
          </li>
          <li>
            <strong>Announcements and alerts</strong>. Announcement bars, a sticky Add to Cart
            bar and low stock alerts from your real inventory.
          </li>
        </ul>
      </div>
    </div>
  );
}
