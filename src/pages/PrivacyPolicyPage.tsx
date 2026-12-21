import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  ChevronLeft,
  Clock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
} from 'lucide-react';

export const PrivacyPolicyPage: React.FC = () => {
  const navigate = useNavigate();

  // Match mobile browser / Android status bar tint to grey navbar
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previousColor = meta?.getAttribute('content') || '#0f172a';
    if (meta) {
      meta.setAttribute('content', '#e2e8f0');
    }
    return () => {
      if (meta) {
        meta.setAttribute('content', previousColor);
      }
    };
  }, []);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/profile');
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#111111] font-sans">
      {/* Fixed Grey Navbar with Android status bar safe-area padding */}
      <header
        id="privacy-navbar"
        className="fixed top-0 inset-x-0 z-30 bg-slate-200 border-b border-slate-300 shadow-2xs pt-safe"
      >
        <div className="max-w-3xl mx-auto px-4 sm:px-8 h-[56px] sm:h-[60px] flex items-center gap-2.5">
          <button
            id="privacy-back-btn"
            type="button"
            onClick={handleBack}
            aria-label="Back"
            className="w-9 h-9 -ml-2 flex items-center justify-center text-[#111111] active:opacity-60 transition cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2]" />
          </button>

          <h1 className="text-[17px] sm:text-lg font-semibold text-[#111111] tracking-tight leading-none truncate">
            Privacy Policy
          </h1>
        </div>
      </header>

      {/* Main Content (Unboxed, responsive across phone, tablet, and desktop) */}
      <main className="pt-safe">
        <article className="max-w-3xl mx-auto px-5 sm:px-8 pt-[76px] sm:pt-[88px] pb-16 space-y-8 text-sm sm:text-[15px] text-slate-700 leading-relaxed">
          {/* Intro */}
          <header className="space-y-3 border-b border-slate-200 pb-6">
            <h2 className="text-2xl sm:text-3xl font-bold text-[#111111] tracking-tight">
              Privacy Policy
            </h2>
            <p className="text-slate-600">
              SmartRun: Order Management, operated by{' '}
              <strong className="font-semibold text-[#111111]">
                SmartRun Material Pvt. Ltd.
              </strong>{' '}
              (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;), is committed
              to protecting the privacy of our authorized operators, delivery partners, and
              customers. This Privacy Policy explains how information is collected, used, stored,
              and safeguarded across our warehouse, order management, and dispatch platform.
            </p>
          </header>

          {/* Section 1 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              1. Information We Collect
            </h3>
            <p>
              We collect only the information necessary to authenticate authorized users, fulfill
              orders accurately, and coordinate deliveries:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>
                <strong>Account &amp; Authentication Data:</strong> Email address, display name,
                profile photo URL (when provided via sign-in), and role verification records.
              </li>
              <li>
                <strong>Order &amp; Fulfillment Records:</strong> Order IDs, line items, pricing
                summaries, packing verification states, status timestamps, and cancellation
                reasons.
              </li>
              <li>
                <strong>Customer &amp; Delivery Details:</strong> Recipient name, phone number,
                delivery address, assigned rider details, vehicle information, and delivery
                confirmation timestamps.
              </li>
              <li>
                <strong>Device &amp; Technical Information:</strong> Notification tokens,
                browser or device platform details, and basic diagnostic logs needed to keep
                the application reliable and secure.
              </li>
            </ul>
          </section>

          {/* Section 2 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              2. How We Use Information
            </h3>
            <p>Information collected through SmartRun: Order Management is used strictly to:</p>
            <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
              <li>Verify authorized administrator and operator access.</li>
              <li>Support order review, packing, SKU verification, and dispatch workflows.</li>
              <li>Assign delivery partners and maintain accurate delivery and order history.</li>
              <li>Deliver real-time order alerts, audio notifications, and status updates.</li>
              <li>
                Prevent unauthorized access, maintain audit logs, and meet legal or tax
                obligations.
              </li>
            </ul>
            <p className="text-slate-600">
              We do not sell, rent, or trade operator, rider, or customer personal data to
              advertisers or third-party data brokers.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              3. Data Sharing &amp; Service Providers
            </h3>
            <p>
              Data is shared solely on a need-to-know basis with authorized internal operations
              staff, assigned delivery partners fulfilling an active order, and trusted cloud
              infrastructure providers (such as authentication and Google Sign-In, database, maps,
              hosting, and push notification services) bound by security and confidentiality obligations. We may
              also disclose information when required by law or valid legal process.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              4. Device Permissions
            </h3>
            <p>
              The application may request optional permissions solely to support operational
              tasks: push notifications and audio alerts for incoming orders, and camera access
              for barcode or SKU verification. No camera feed is recorded or uploaded during
              local scanning. Permissions may be adjusted or revoked at any time in your device
              settings.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              5. Data Storage, Security &amp; Retention
            </h3>
            <p>
              Communications between the application and backend services are encrypted in
              transit using TLS, and stored records are protected by database encryption and
              role-based access controls. Account and operational preferences are retained only
              for as long as necessary to support active operations. Certain completed order and
              billing records may be retained in restricted archives as required by applicable
              tax, accounting, and statutory rules.
            </p>
          </section>

          {/* Section 6 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              6. Your Privacy Rights &amp; Account Deletion
            </h3>
            <p>
              Subject to applicable law, you may request access to, correction of, or deletion
              of your personal account information. To submit a permanent account and data
              deletion request directly in the app, visit our{' '}
              <Link
                to="/delete-account-policy"
                className="font-semibold text-[#111111] underline underline-offset-2 hover:opacity-75 transition"
              >
                Account Delete
              </Link>{' '}
              page.
            </p>
          </section>

          {/* Section 7 */}
          <section className="space-y-2.5">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              7. Changes to This Policy
            </h3>
            <p>
              We may update this Privacy Policy periodically to reflect changes in our
              operations, technology, or regulatory requirements. Any revisions will be posted on
              this page and take effect upon publication.
            </p>
          </section>

          {/* Section 8 */}
          <section className="space-y-4 border-t border-slate-200 pt-6">
            <h3 className="text-base sm:text-lg font-semibold text-[#111111] tracking-tight">
              8. Contact Us &amp; Grievance Redressal
            </h3>
            <p className="text-slate-600">
              If you have questions about this Privacy Policy, wish to exercise your data rights,
              or have a grievance, our support team and designated Grievance Officer are available
              to assist you:
            </p>

            <div className="border-l-2 border-slate-300 pl-4 sm:pl-5 py-1 space-y-3">
              <div className="flex items-start gap-2.5">
                <Building2 className="w-[18px] h-[18px] text-[#111111] shrink-0 mt-0.5" />
                <p className="font-semibold text-[#111111]">
                  SmartRun Material Pvt. Ltd.
                </p>
              </div>

              <div className="space-y-2.5 text-slate-700">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <p>
                    <span className="font-semibold text-[#111111]">
                      Company &amp; Warehouse Address:
                    </span>{' '}
                    SmartRun Material Pvt. Ltd., Kheyadah Village, Bhagabanpur, Kolkata 700150,
                    West Bengal, India
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <Phone className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <p>
                    <span className="font-semibold text-[#111111]">Support Helpline:</span>{' '}
                    <a
                      href="tel:+918777400280"
                      className="font-medium text-[#111111] underline underline-offset-2 hover:opacity-75 transition"
                    >
                      +91 87774 00280
                    </a>
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <Mail className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <p>
                    <span className="font-semibold text-[#111111]">Official Support Email:</span>{' '}
                    <a
                      href="mailto:support@smartrun.in"
                      className="font-medium text-[#111111] underline underline-offset-2 hover:opacity-75 transition"
                    >
                      support@smartrun.in
                    </a>
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <p>
                    <span className="font-semibold text-[#111111]">Grievance Officer:</span>{' '}
                    <a
                      href="mailto:grievance@smartrun.in"
                      className="font-medium text-[#111111] underline underline-offset-2 hover:opacity-75 transition"
                    >
                      grievance@smartrun.in
                    </a>
                  </p>
                </div>

                <div className="flex items-start gap-2.5">
                  <Clock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                  <p>
                    <span className="font-semibold text-[#111111]">Depot Working Hours:</span>{' '}
                    Monday to Sunday, 8:00 AM &ndash; 10:00 PM IST
                  </p>
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3">
                <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                  <strong className="font-semibold text-[#111111]">
                    Statutory SLA under IT Rules, 2021:
                  </strong>{' '}
                  Formal data grievances submitted to our Grievance Officer are acknowledged within
                  24 business hours and fully resolved within 15 calendar days from the date of
                  receipt.
                </p>
              </div>
            </div>
          </section>
        </article>
      </main>
    </div>
  );
};
