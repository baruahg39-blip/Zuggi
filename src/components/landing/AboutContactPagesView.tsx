import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileCheck,
  IndianRupee,
  Mail,
  MapPin,
  Navigation,
  Package,
  Phone,
  Send,
  ShieldCheck,
  Truck,
  AlertCircle
} from 'lucide-react';
import { applyClientSeo, navigateSpa } from '../../utils/seo';
import { ZUGGI_BUSINESS_INFO } from '../../constants/businessRegistration';
import { getCustomerWhatsAppLoadUrl } from '../../constants/whatsapp';
import { WhatsAppIcon } from '../shared/FloatingWhatsAppButton';

interface AboutContactPagesViewProps {
  page: 'about' | 'contact';
  onOpenAuth: (role: 'customer' | 'driver' | 'admin') => void;
  onSwitchToPartner: () => void;
}

const MARKETPLACE_WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Shippers Post Commercial Loads',
    description:
      'Submit your Pickup City, Drop City, Material Type, Weight, and Vehicle Size online on zuggi.in or directly via our WhatsApp Dispatch Desk.'
  },
  {
    step: '02',
    title: 'Verified Fleet Partners Quote or Accept',
    description:
      'Partners submit RC, Driving Licence, PAN/Aadhaar, and live selfie for manual admin verification before they can quote on or accept commercial loads.'
  },
  {
    step: '03',
    title: 'Admin Dispatch Verifies & Assigns',
    description:
      'Our Guwahati dispatch team reviews vehicle suitability, partner KYC status, and agreed freight rate before confirming truck assignment.'
  },
  {
    step: '04',
    title: 'Pickup PIN, Delivery PIN & e-POD Handover',
    description:
      'Every confirmed app-active trip is secured by 4-digit Pickup and Delivery PINs, electronic Proof of Delivery (e-POD), and live GPS tracking.'
  },
  {
    step: '05',
    title: 'Direct Freight Settlement & Transparent Platform Fee',
    description:
      'Shippers settle agreed freight directly with the assigned transport partner upon verified delivery. Partners remit the transparent Zuggi platform fee via official UPI and receive a GST receipt.'
  }
];

const BOOKING_ASSISTANCE_CHECKLIST = [
  { label: 'Pickup City', detail: 'Exact loading town, industrial area, or godown locality' },
  { label: 'Drop City', detail: 'Destination city, state, and unloading hub' },
  { label: 'Material Type', detail: 'Cargo description (e.g. FMCG cartons, tea chests, steel, hardware)' },
  { label: 'Cargo Weight', detail: 'Approximate weight in kg or Metric Tonnes (MT)' },
  { label: 'Vehicle Size', detail: 'Required truck tier (Tata Ace, Bolero Pickup, 14ft/17ft, 20ft, 32ft, or Trailer)' }
];

export const AboutContactPagesView: React.FC<AboutContactPagesViewProps> = ({
  page,
  onOpenAuth,
  onSwitchToPartner
}) => {
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactTopic, setContactTopic] = useState('Request a Truck / Early Pilot Booking');
  const [contactMessage, setContactMessage] = useState('');
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactStatus, setContactStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (page === 'about') {
      applyClientSeo({
        title: 'About Zuggi — Transparent Commercial Freight Marketplace | Guwahati, Assam',
        description:
          'Operated under Trade Name Zuggi (Udyam: UDYAM-AS-03-0106806, GSTIN: 18DJPPP8976P1ZM) in Guwahati, Assam. Now onboarding verified fleet partners ahead of full commercial launch on 1 January 2027.',
        canonicalPath: '/about',
        robots: 'index, follow'
      });
    } else {
      applyClientSeo({
        title: 'Contact Zuggi Dispatch Desk — Guwahati, Assam (8:00 AM – 9:00 PM IST)',
        description:
          'Reach Zuggi Dispatch Desk in Guwahati, Assam at +91 96789 44132 or baruahg39@gmail.com (8:00 AM – 9:00 PM IST) for pilot truck bookings, fleet partner onboarding, and support.',
        canonicalPath: '/contact',
        robots: 'index, follow'
      });
    }
  }, [page]);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus(null);
    if (!contactName.trim() || !contactPhone.trim() || !contactMessage.trim()) {
      setContactStatus({
        type: 'error',
        text: 'Please enter your name, mobile number, and shipment or onboarding details.'
      });
      return;
    }

    setContactSubmitting(true);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: contactName.trim(),
          phone: contactPhone.trim(),
          email: contactEmail.trim(),
          topic: contactTopic,
          message: contactMessage.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit inquiry. Please WhatsApp or email our dispatch desk.');
      }
      setContactStatus({
        type: 'success',
        text: `Inquiry received. Our Guwahati dispatch desk responds between ${ZUGGI_BUSINESS_INFO.supportHours}.`
      });
      setContactName('');
      setContactPhone('');
      setContactEmail('');
      setContactMessage('');
    } catch (err) {
      setContactStatus({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to send message right now.'
      });
    } finally {
      setContactSubmitting(false);
    }
  };

  if (page === 'about') {
    return (
      <div className="bg-[#F8FAFC] text-[#0B1120] min-h-[75vh]">
        {/* Hero */}
        <section className="bg-[#0B1120] text-white border-b border-slate-800">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 space-y-5">
            <button
              type="button"
              onClick={() => navigateSpa('/')}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Zuggi Home
            </button>

            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#F97316]">
              <Building2 className="w-4 h-4" />
              <span>About Zuggi · Guwahati, Assam</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight">
              A Direct, Transparent Commercial Freight Marketplace for Assam &amp; Northeast India
            </h1>

            <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl">
              Operated under Trade Name <strong className="text-white">{ZUGGI_BUSINESS_INFO.tradeName}</strong>{' '}
              (MSME Udyam: <span className="font-mono text-white">{ZUGGI_BUSINESS_INFO.udyamNumber}</span>, GSTIN:{' '}
              <span className="font-mono text-white">{ZUGGI_BUSINESS_INFO.gstin}</span>) and headquartered in{' '}
              <strong className="text-white">Guwahati, Assam</strong>, Zuggi connects commercial shippers directly with
              manually verified fleet owners and drivers across 8+ core Northeast and East India freight corridors.
            </p>

            {/* Honest Pre-Launch & Onboarding Status Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
              <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                <p className="text-xs font-extrabold text-[#F97316]">Now Onboarding Transporters</p>
                <p className="text-xs text-slate-300 mt-1">
                  Verified Fleet Owners &amp; Drivers Across Assam &amp; Northeast India
                </p>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                <p className="text-xs font-extrabold text-emerald-400">Full Commercial Launch: 1 January 2027</p>
                <p className="text-xs text-slate-300 mt-1">
                  Early Shipper &amp; Fleet Partner Registrations Open
                </p>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                <p className="text-xs font-extrabold text-white">8+ Core NE Corridors</p>
                <p className="text-xs text-slate-300 mt-1">
                  Guwahati, Dibrugarh, Jorhat, Silchar, Dimapur, Agartala, Shillong &amp; Kolkata
                </p>
              </div>
              <div className="rounded-xl bg-white/5 border border-white/10 p-4">
                <p className="text-xs font-extrabold text-white">Trip PIN &amp; Live Tracking</p>
                <p className="text-xs text-slate-300 mt-1">
                  OTP-verified pickup/delivery handover and live GPS tracking on confirmed app-active trips
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-12">
          {/* Who Operates Zuggi */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 space-y-5 shadow-xs">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                Registered Commercial Entity
              </p>
              <h2 className="text-2xl font-extrabold text-[#0B1120]">Who Operates Zuggi</h2>
            </div>

            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Zuggi is an independent Indian freight-tech marketplace built in Guwahati, Assam to bring structured
              documentation, verified transporter onboarding, and transparent pricing to Northeast commercial road
              transport. We are actively onboarding shippers, drivers, and fleet owners for early pilot dispatches ahead
              of our full scheduled commercial launch on <strong>1 January 2027</strong>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Trade Name</span>
                <span className="block text-sm font-extrabold text-[#0B1120] mt-1">{ZUGGI_BUSINESS_INFO.tradeName}</span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">MSME / Udyam</span>
                <span className="block text-sm font-mono font-bold text-[#0B1120] mt-1">{ZUGGI_BUSINESS_INFO.udyamNumber}</span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">GSTIN</span>
                <span className="block text-sm font-mono font-bold text-[#0B1120] mt-1">{ZUGGI_BUSINESS_INFO.gstin}</span>
              </div>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500">Headquarters</span>
                <span className="block text-sm font-bold text-[#0B1120] mt-1">{ZUGGI_BUSINESS_INFO.shortLocation}</span>
              </div>
            </div>
          </section>

          {/* How Our Direct Marketplace Works */}
          <section className="space-y-6">
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                Transparent 5-Step Workflow
              </p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0B1120]">
                How the Zuggi Direct Marketplace Works
              </h2>
              <p className="text-sm text-slate-600 max-w-2xl">
                No hidden broker markups and no exaggerated promises—every step from load posting to delivery handover
                and freight settlement is verifiable.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {MARKETPLACE_WORKFLOW_STEPS.map((item) => (
                <div
                  key={item.step}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-2.5"
                >
                  <div className="w-9 h-9 rounded-xl bg-orange-50 border border-orange-200 text-[#F97316] font-extrabold text-xs flex items-center justify-center font-mono">
                    {item.step}
                  </div>
                  <h3 className="text-base font-extrabold text-[#0B1120]">{item.title}</h3>
                  <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{item.description}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Verification & Accountability */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 grid grid-cols-1 md:grid-cols-3 gap-6 shadow-xs">
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#0B1120] text-emerald-400 flex items-center justify-center">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-[#0B1120]">Manual Admin KYC Verification</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Partners submit RC, Driving Licence, PAN/Aadhaar, and live selfie for manual admin verification before
                dispatch.
              </p>
            </div>
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#0B1120] text-[#F97316] flex items-center justify-center">
                <Navigation className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-[#0B1120]">PIN Handover &amp; Live GPS</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Confirmed app-active trips include 4-digit Pickup and Delivery PIN verification, photo e-POD capture,
                and real-time GPS tracking until unloading completes.
              </p>
            </div>
            <div className="space-y-2">
              <div className="w-10 h-10 rounded-xl bg-[#0B1120] text-emerald-400 flex items-center justify-center">
                <IndianRupee className="w-5 h-5" />
              </div>
              <h3 className="text-base font-extrabold text-[#0B1120]">Direct Freight Settlement</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Shippers settle agreed freight directly with verified transport partners. Partners remit a transparent
                platform fee to Zuggi with official GST commission receipts.
              </p>
            </div>
          </section>

          {/* Two Clear Primary Actions */}
          <section className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-[#0B1120] text-white rounded-2xl p-6 sm:p-7 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F97316]">
                <Package className="w-4 h-4" /> For Shippers &amp; Businesses
              </div>
              <h3 className="text-xl font-extrabold">Request a Truck / Post Load</h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Early pilot bookings are open now with personal dispatch desk confirmation. Full scheduled commercial
                operations launch on <strong>1 January 2027</strong>.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => navigateSpa('/')}
                  className="px-5 py-2.5 rounded-xl bg-[#F97316] hover:bg-orange-600 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <span>Request a Truck / Post Load</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuth('customer')}
                  className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
                >
                  Shipper Sign In
                </button>
              </div>
            </div>

            <div className="bg-white border-2 border-slate-200 rounded-2xl p-6 sm:p-7 space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <Truck className="w-4 h-4" /> For Truck Owners &amp; Drivers
              </div>
              <h3 className="text-xl font-extrabold text-[#0B1120]">Register Fleet / Join Partner Network</h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Onboard your commercial vehicle early for Assam &amp; Northeast corridors. Submit RC, DL, PAN/Aadhaar,
                and live selfie in the Partner App for admin verification.
              </p>
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onSwitchToPartner}
                  className="px-5 py-2.5 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                >
                  <span>Register Fleet / Join Partner Network</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigateSpa('/contact')}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#0B1120] text-xs sm:text-sm font-semibold transition cursor-pointer"
                >
                  Contact Dispatch Desk
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

  // CONTACT PAGE (/contact)
  return (
    <div className="bg-[#F8FAFC] text-[#0B1120] min-h-[75vh]">
      <section className="bg-[#0B1120] text-white border-b border-slate-800">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-14 space-y-4">
          <button
            type="button"
            onClick={() => navigateSpa('/')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-white transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Zuggi Home
          </button>

          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#F97316]">
            <Clock className="w-4 h-4" />
            <span>Guwahati Dispatch &amp; Onboarding Desk · {ZUGGI_BUSINESS_INFO.supportHours}</span>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            Contact Zuggi Dispatch &amp; Partner Support
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-2xl">
            Submit your load online or message our Guwahati dispatch desk directly on WhatsApp or email. Early pilot
            bookings and transporter onboarding are open ahead of full commercial launch on{' '}
            <strong className="text-white">1 January 2027</strong>.
          </p>
        </div>
      </section>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-10">
        {/* Exact Booking Assistance Steps */}
        <section className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-7 space-y-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-[#F97316]">
                How to Get Fast Booking Assistance
              </p>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B1120] mt-1">
                Share These 5 Details Online or on WhatsApp
              </h2>
            </div>
            <a
              href={getCustomerWhatsAppLoadUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold transition shadow-sm shrink-0"
            >
              <WhatsAppIcon className="w-4 h-4 shrink-0" />
              <span>WhatsApp Dispatch Desk ({ZUGGI_BUSINESS_INFO.phone})</span>
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {BOOKING_ASSISTANCE_CHECKLIST.map((item, idx) => (
              <div key={item.label} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                <span className="text-[10px] font-mono font-bold text-[#F97316]">0{idx + 1}</span>
                <p className="text-sm font-extrabold text-[#0B1120]">{item.label}</p>
                <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-600 flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              You can also post your load directly on the{' '}
              <button
                type="button"
                onClick={() => navigateSpa('/')}
                className="font-bold text-[#F97316] hover:underline cursor-pointer"
              >
                Zuggi Homepage booking form
              </button>{' '}
              to generate an instant Tracking ID, or email{' '}
              <a href={`mailto:${ZUGGI_BUSINESS_INFO.email}`} className="font-bold text-[#0B1120] hover:underline">
                {ZUGGI_BUSINESS_INFO.email}
              </a>
              .
            </span>
          </p>
        </section>

        {/* Contact Info + Inquiry Form */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 space-y-3.5 text-sm">
            <div className="flex items-start gap-3 p-4 rounded-xl bg-white border border-slate-200">
              <Clock className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#0B1120]">Dispatch &amp; Support Hours</div>
                <div className="text-slate-700 font-semibold text-sm mt-0.5">
                  {ZUGGI_BUSINESS_INFO.supportHours} (All Days)
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  Messages received after 9:00 PM IST are answered first thing the next morning.
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 p-4 rounded-xl bg-white border border-slate-200">
              <Phone className="w-5 h-5 text-emerald-600 shrink-0" />
              <div>
                <div className="font-bold text-[#0B1120]">Dispatch &amp; Partner Helpline (Call / WhatsApp)</div>
                <a
                  href="tel:+919678944132"
                  className="text-slate-800 font-bold hover:text-[#F97316] tabular-nums"
                >
                  {ZUGGI_BUSINESS_INFO.phone}
                </a>
              </div>
            </div>

            <div className="flex items-center gap-3 p-4 rounded-xl bg-white border border-slate-200">
              <Mail className="w-5 h-5 text-[#0B1120] shrink-0" />
              <div>
                <div className="font-bold text-[#0B1120]">Support, Booking &amp; Grievance Email</div>
                <a
                  href={`mailto:${ZUGGI_BUSINESS_INFO.email}`}
                  className="text-slate-800 font-semibold hover:text-[#F97316]"
                >
                  {ZUGGI_BUSINESS_INFO.email}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-xl bg-white border border-slate-200">
              <MapPin className="w-5 h-5 text-[#F97316] shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-[#0B1120]">Guwahati Office</div>
                <div className="text-slate-600 text-xs sm:text-sm mt-0.5">
                  {ZUGGI_BUSINESS_INFO.officeAddress}
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 rounded-xl bg-[#0B1120] text-slate-200 border border-slate-800">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  Registered Commercial Entity
                </div>
                <div className="text-xs sm:text-sm font-bold text-white">
                  Trade Name: {ZUGGI_BUSINESS_INFO.tradeName}
                </div>
                <div className="text-xs font-mono text-slate-300">
                  GSTIN: {ZUGGI_BUSINESS_INFO.gstin}
                </div>
                <div className="text-xs font-mono text-slate-300">
                  MSME / Udyam: {ZUGGI_BUSINESS_INFO.udyamNumber}
                </div>
                <div className="text-xs text-slate-400">
                  Headquarters: {ZUGGI_BUSINESS_INFO.headquarters}
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-7 shadow-xs">
            <h2 className="text-lg sm:text-xl font-extrabold text-[#0B1120]">Send a Dispatch or Onboarding Inquiry</h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Include your Pickup City, Drop City, Material Type, Weight, and Vehicle Size. Our Guwahati team responds
              between {ZUGGI_BUSINESS_INFO.supportHours}.
            </p>

            <form onSubmit={handleContactSubmit} className="mt-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Full Name / Business *
                  </label>
                  <input
                    type="text"
                    value={contactName}
                    onChange={(e) => setContactName(e.target.value)}
                    placeholder="Your name or business"
                    required
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white text-sm text-[#0B1120] outline-none focus:border-[#0B1120]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91 98XXX XXXXX"
                    required
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white text-sm text-[#0B1120] outline-none focus:border-[#0B1120]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    placeholder="company@example.com"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white text-sm text-[#0B1120] outline-none focus:border-[#0B1120]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Inquiry Type
                  </label>
                  <select
                    value={contactTopic}
                    onChange={(e) => setContactTopic(e.target.value)}
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white text-sm text-[#0B1120] outline-none focus:border-[#0B1120] cursor-pointer"
                  >
                    <option>Request a Truck / Early Pilot Booking</option>
                    <option>Register Fleet / Partner Onboarding</option>
                    <option>Enterprise / Regular Corridor Inquiry</option>
                    <option>Billing, GST, e-POD &amp; Support</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Pickup City, Drop City, Material, Weight &amp; Vehicle Size *
                </label>
                <textarea
                  rows={4}
                  value={contactMessage}
                  onChange={(e) => setContactMessage(e.target.value)}
                  placeholder="Example: Pickup: Guwahati (Beltola) -> Drop: Dibrugarh | Material: FMCG Cartons | Weight: 4.5 MT | Vehicle: 17ft Eicher."
                  required
                  className="w-full p-3.5 rounded-xl border border-slate-300 bg-slate-50/50 focus:bg-white text-sm text-[#0B1120] outline-none focus:border-[#0B1120]"
                />
              </div>

              {contactStatus && (
                <div
                  className={`p-3.5 rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 ${
                    contactStatus.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-red-50 text-red-800 border border-red-200'
                  }`}
                >
                  {contactStatus.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{contactStatus.text}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={contactSubmitting}
                className="w-full sm:w-auto min-h-[46px] px-7 rounded-xl bg-[#0B1120] hover:bg-slate-800 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
              >
                <Send className="w-4 h-4" />
                <span>{contactSubmitting ? 'Sending Inquiry...' : 'Submit Inquiry'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
