import type { Route } from "./+types/privacy";
import { useLoaderData } from "react-router";
import styles from "./_index/styles.module.css";

// The public privacy policy (linked from the Shopify App Store listing): no login needed.
// The contact address comes from the SUPPORT_EMAIL environment variable on the server.
export const loader = async () => ({ supportEmail: process.env.SUPPORT_EMAIL || "" });

export const meta: Route.MetaFunction = () => [{ title: "Boostify privacy policy" }];

const UPDATED = "December 10, 2026";

export default function Privacy() {
  const { supportEmail } = useLoaderData<typeof loader>();
  return (
    <main className={styles.index} style={{ alignItems: "flex-start", textAlign: "left" }}>
      <article style={{ maxWidth: "46rem", lineHeight: 1.6, padding: "2rem 0" }}>
        <h1>Boostify privacy policy</h1>
        <p>Last updated: {UPDATED}</p>

        <p>
          Boostify (&ldquo;the app&rdquo;, &ldquo;we&rdquo;) is a Shopify app by Boostify Labs that adds
          announcement bars, a sticky Add to Cart bar, a cart progress bar, product bundles, cart
          recommendations and low stock alerts to a Shopify store. This policy explains what
          information the app uses when a merchant installs it, and what it means for the
          merchant&rsquo;s customers.
        </p>

        <h2>Information we collect from merchants</h2>
        <ul>
          <li>
            <strong>Store login session.</strong> When you install Boostify, Shopify gives the app an
            access token for your store, together with your store&rsquo;s domain. We keep these in our
            database so the app can work in your Shopify admin. If you sign in as a staff member, the
            session can also include the name, email address and locale that Shopify provides for
            that staff account.
          </li>
          <li>
            <strong>Your Boostify settings.</strong> The settings you save in the app (texts, colours,
            bundles, chosen products and similar) are stored in your own Shopify store as app
            metafields, not on our servers.
          </li>
        </ul>
        <p>
          Boostify asks Shopify only for permission to read products (for the product pickers and
          recommendations) and to create the automatic discount used by Product Bundles.
        </p>

        <h2>Information about your customers</h2>
        <p>
          Boostify does not collect, store or sell personal information about your customers. Its
          storefront features run in the shopper&rsquo;s browser and only talk to your own Shopify
          store (for example to read the cart or add a product to it). They do not send data to our
          servers or to any third party.
        </p>
        <p>
          The only thing the app keeps in a shopper&rsquo;s browser is a note that an announcement
          bar was closed, so it stays closed during that visit. It is kept in the browser&rsquo;s
          session storage, contains no personal information, and is deleted when the browser tab is
          closed.
        </p>

        <h2>How we use information</h2>
        <p>
          We use the store login session only to show the Boostify admin pages to you and to save
          your settings in your store. We do not use it for advertising, and we do not share it with
          anyone except as required by law.
        </p>

        <h2>Data retention and deletion</h2>
        <p>
          When you uninstall Boostify, we delete your store&rsquo;s login sessions. Shopify removes
          the app&rsquo;s settings from your store when the app is uninstalled. We also respond to
          Shopify&rsquo;s privacy (GDPR) requests: 48 hours after uninstall, Shopify asks us to erase
          any remaining store data, and we do. Because we hold no customer data, there is nothing to
          return or erase for individual customers.
        </p>

        <h2>Security</h2>
        <p>
          All traffic to the app uses HTTPS. Access to our servers and database is restricted, and
          Shopify only accepts the app&rsquo;s requests from our own servers.
        </p>

        <h2>Your rights</h2>
        <p>
          You can ask us at any time what store information we hold, or ask us to delete it. Your
          customers can make privacy requests through your store; Shopify forwards them to us.
        </p>

        <h2>Changes</h2>
        <p>
          We may update this policy when the app changes. The date at the top shows the latest
          version.
        </p>

        <h2>Contact</h2>
        <p>
          {supportEmail ? (
            <>
              Questions about this policy: <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
            </>
          ) : (
            "Questions about this policy: use the support contact on Boostify's Shopify App Store listing."
          )}
        </p>
      </article>
    </main>
  );
}
