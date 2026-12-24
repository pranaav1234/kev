import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, MessageCircle } from 'lucide-react';
import { DEFAULT_CHENNAI_COORDS, LatLngPoint, SiteLocationMap } from '../components/SiteLocationMap';
import { useAuth } from '../context/AuthContext';
import { STATIC_SERVICES } from '../data/staticCatalog';
import { isQuotaExceededError } from '../services/firebase';
import { createEnquiryInFirestore, fetchActiveServices } from '../services/firestoreData';
import { Service } from '../types';
import { buildWhatsappUrl } from '../utils/format';

const STEPS = [
  'Select Service',
  'Property Details',
  'Requirements',
  'Customer Details',
  'Review & Submit',
];

const QUICK_CATEGORIES = [
  'New Home Construction',
  'Complete House Renovation',
  'Interior Design',
  'Modular Kitchen',
  'Bathroom Renovation',
  'Commercial Construction',
  'Structural Repair',
  'Waterproofing',
];

export function QuotePage() {
  const { siteContent } = useAuth();
  const [searchParams] = useSearchParams();
  const [step, setStep] = useState(0);
  const [services, setServices] = useState<Service[]>(STATIC_SERVICES);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedEnquiry, setSubmittedEnquiry] = useState<{
    enquiryNumber: string;
    selectedServiceTitle: string;
    customerName: string;
    location: string;
    phone: string;
    viaWhatsapp?: boolean;
  } | null>(null);

  const [form, setForm] = useState({
    serviceCategory: searchParams.get('category') || 'Construction',
    selectedServiceTitle: searchParams.get('service') || 'New Home Construction',
    propertyType: 'Independent House / Villa',
    location: '',
    plotAreaSqFt: '1800',
    builtUpAreaSqFt: '2400',
    floors: '2',
    buildingCondition: 'New Plot' as 'New Plot' | 'Existing Building',
    workDescription: '',
    materialPreference: 'Premium' as 'Standard' | 'Premium' | 'Architectural Bespoke',
    timeline: '6 - 12 months',
    budgetRange: '₹40L – ₹80L',
    additionalRequirements: '',
    name: '',
    email: '',
    phone: '',
    siteAddress: '',
  });

  const [siteCoordinates, setSiteCoordinates] = useState<LatLngPoint>(DEFAULT_CHENNAI_COORDS);

  useEffect(() => {
    let active = true;
    fetchActiveServices().then((list) => {
      if (active) setServices(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const validateStep = (): boolean => {
    setError('');
    if (step === 0 && !form.selectedServiceTitle) {
      setError('Please choose a service to continue.');
      return false;
    }
    if (step === 1 && form.location.trim().length < 2) {
      setError('Please enter the building location or Chennai locality.');
      return false;
    }
    if (step === 2 && form.workDescription.trim().length < 3) {
      setError('Please describe your work requirements (at least 3 characters).');
      return false;
    }
    if (step === 3) {
      const emailOk = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(form.email.trim());
      const digits = form.phone.replace(/\D/g, '');
      if (form.name.trim().length < 2) {
        setError('Please enter your full name.');
        return false;
      }
      if (!emailOk) {
        setError('Please enter a valid email address.');
        return false;
      }
      if (digits.length < 10) {
        setError('Please enter a valid 10-digit mobile number.');
        return false;
      }
      if (form.siteAddress.trim().length < 5) {
        setError('Please enter your site address (door no, street, locality).');
        return false;
      }
    }
    return true;
  };

  const handleNext = () => {
    if (validateStep()) setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleSubmit = async (viaWhatsapp = false) => {
    if (!validateStep()) return;
    setError('');
    setSubmitting(true);
    try {
      const created = await createEnquiryInFirestore({
        serviceCategory: form.serviceCategory,
        selectedServiceTitle: form.selectedServiceTitle,
        propertyDetails: {
          propertyType: form.propertyType,
          location: form.location.trim(),
          plotAreaSqFt: Number(form.plotAreaSqFt) || 0,
          builtUpAreaSqFt: Number(form.builtUpAreaSqFt) || 0,
          floors: Number(form.floors) || 1,
          buildingCondition: form.buildingCondition,
          siteCoordinates,
        },
        requirements: {
          workDescription: form.workDescription.trim(),
          materialPreference: form.materialPreference,
          timeline: form.timeline,
          budgetRange: form.budgetRange,
          additionalRequirements: form.additionalRequirements.trim(),
        },
        customerDetails: {
          name: form.name.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          siteAddress: form.siteAddress.trim(),
        },
      });
      setSubmittedEnquiry({
        enquiryNumber: created.enquiryNumber,
        selectedServiceTitle: created.selectedServiceTitle,
        customerName: form.name.trim(),
        location: form.location.trim(),
        phone: form.phone.trim(),
        viaWhatsapp,
      });
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setError(
          'Our daily online booking quota has been reached. Please tap "Send on WhatsApp" below to send your details straight to our team.'
        );
      } else {
        setError(
          'Could not save your booking request right now. Please check your internet connection and retry, or tap "Send on WhatsApp" below.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const directWhatsappMessage = [
    `Hello ${siteContent?.companyName || 'Kaveri Buildcraft'}, I would like to book a site visit & request a quote.`,
    form.selectedServiceTitle ? `Service: ${form.selectedServiceTitle} (${form.serviceCategory})` : '',
    form.propertyType ? `Property: ${form.propertyType} · ${form.buildingCondition}` : '',
    form.location.trim() ? `Location: ${form.location.trim()}` : '',
    `Area: Plot ${form.plotAreaSqFt || 0} sq.ft · Built-up ${form.builtUpAreaSqFt || 0} sq.ft · ${form.floors || 1} floor(s)`,
    form.workDescription.trim() ? `Work Details: ${form.workDescription.trim()}` : '',
    form.materialPreference ? `Material: ${form.materialPreference}` : '',
    form.timeline ? `Timeline: ${form.timeline}` : '',
    form.budgetRange ? `Budget: ${form.budgetRange}` : '',
    form.additionalRequirements.trim() ? `Notes: ${form.additionalRequirements.trim()}` : '',
    form.name.trim() ? `Name: ${form.name.trim()}` : '',
    form.phone.trim() ? `Phone: ${form.phone.trim()}` : '',
    form.email.trim() ? `Email: ${form.email.trim()}` : '',
    form.siteAddress.trim() ? `Site Address: ${form.siteAddress.trim()}` : '',
    `Site Pin: https://maps.google.com/?q=${siteCoordinates.lat.toFixed(5)},${siteCoordinates.lng.toFixed(5)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const directWhatsappUrl = buildWhatsappUrl(
    siteContent?.whatsappNumber || '918825898977',
    directWhatsappMessage
  );

  if (submittedEnquiry) {
    const waConfirmUrl = buildWhatsappUrl(
      siteContent?.whatsappNumber || '918825898977',
      [
        `Hello ${siteContent?.companyName || 'Kaveri Buildcraft'},`,
        `Booking Reference: ${submittedEnquiry.enquiryNumber}`,
        `Service: ${submittedEnquiry.selectedServiceTitle}`,
        `Property: ${form.propertyType} (${form.buildingCondition})`,
        `Area: Plot ${form.plotAreaSqFt || 0} sq.ft · Built-up ${form.builtUpAreaSqFt || 0} sq.ft · ${form.floors || 1} floor(s)`,
        `Work Details: ${form.workDescription.trim()}`,
        `Material: ${form.materialPreference} · Timeline: ${form.timeline} · Budget: ${form.budgetRange}`,
        form.additionalRequirements.trim() ? `Notes: ${form.additionalRequirements.trim()}` : '',
        `Name: ${submittedEnquiry.customerName}`,
        `Phone: ${submittedEnquiry.phone}`,
        `Location: ${submittedEnquiry.location}`,
        `Site Address: ${form.siteAddress.trim()}`,
        `Site Pin: https://maps.google.com/?q=${siteCoordinates.lat.toFixed(5)},${siteCoordinates.lng.toFixed(5)}`,
      ]
        .filter(Boolean)
        .join('\n')
    );
    return (
      <div className="mx-auto max-w-2xl px-6 py-24 text-center">
        <CheckCircle2 className="mx-auto h-12 w-12 text-[#2F855A]" />
        <h1 className="mt-5 font-display text-3xl font-medium text-[#1C1B19]">
          {submittedEnquiry.viaWhatsapp ? 'Saved to Admin — Ready to Send on WhatsApp' : 'Booking Request Received'}
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-[#5A544C]">
          Thank you, <strong>{submittedEnquiry.customerName}</strong>! Your full request for{' '}
          <strong>{submittedEnquiry.selectedServiceTitle}</strong> has been saved directly to our Admin Console.
          {submittedEnquiry.viaWhatsapp
            ? ' Tap the green button below to send all details with your reference number on WhatsApp.'
            : ' Our coordinator will call or WhatsApp you shortly to confirm your site visit.'}
        </p>
        <div className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-6">
          <span className="inline-block rounded-full bg-amber-200 px-3 py-0.5 text-[11px] font-semibold text-amber-950">
            Booking Submitted · Payment Pending
          </span>
          <p className="mt-3 text-xs text-[#6A645B]">Your Booking Reference Number</p>
          <p className="mt-1 font-mono text-2xl font-medium text-[#1C1B19]">{submittedEnquiry.enquiryNumber}</p>
          <p className="mt-2 text-xs text-[#6A645B]">
            Have floor plans or site photos? Send them on WhatsApp with this reference number.
          </p>
        </div>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a
            href={waConfirmUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-md bg-emerald-600 px-6 py-3 text-sm font-medium text-white hover:bg-emerald-700"
          >
            <MessageCircle className="h-4 w-4" />
            Send Details on WhatsApp
          </a>
          <Link
            to="/"
            className="rounded-md border border-[#D4CEC4] px-6 py-3 text-sm font-medium text-[#1C1B19] hover:border-[#1C1B19]"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[960px] px-6 py-14 lg:px-10">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Direct Booking · No Account Needed</p>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19]">
          Book a site visit &amp; request a quote
        </h1>
        <p className="mt-3 text-sm text-[#5A544C]">
          No sign-up or login required. Your booking saves securely to our private Admin Console, and our engineers will
          follow up directly with your visit schedule and itemised quote.
        </p>
      </div>

      {/* Stepper */}
      <div className="mt-10 grid grid-cols-2 gap-3 border-y border-[#E4DFD8] py-4 sm:grid-cols-5">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => i < step && setStep(i)}
            className={`text-left text-xs ${
              i === step
                ? 'font-semibold text-[#B85C38]'
                : i < step
                ? 'text-[#1C1B19] cursor-pointer'
                : 'text-[#8D867B] cursor-default'
            }`}
          >
            <div className="font-mono">{`0${i + 1}`}</div>
            <div className="mt-0.5 truncate">{label}</div>
          </button>
        ))}
      </div>

      <div className="mt-8 rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-8">
        {step === 0 && (
          <div>
            <h2 className="font-display text-2xl font-medium text-[#1C1B19]">1. Select your service</h2>
            <p className="mt-1 text-sm text-[#5A544C]">Pick a primary scope of work for your project.</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {(services.length > 0
                ? services.map((s) => ({ title: s.title, category: s.category }))
                : QUICK_CATEGORIES.map((t) => ({ title: t, category: 'Construction' }))
              ).map((item) => {
                const active = form.selectedServiceTitle === item.title;
                return (
                  <button
                    key={item.title}
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        selectedServiceTitle: item.title,
                        serviceCategory: item.category,
                      }))
                    }
                    className={`rounded-md border p-4 text-left transition-colors ${
                      active
                        ? 'border-[#B85C38] bg-[#B85C38]/5'
                        : 'border-[#E4DFD8] hover:border-[#1C1B19]/40'
                    }`}
                  >
                    <div className="text-xs text-[#6A645B]">{item.category}</div>
                    <div className="mt-0.5 text-sm font-semibold text-[#1C1B19]">{item.title}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <h2 className="font-display text-2xl font-medium text-[#1C1B19]">2. Property details</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Property Type</label>
                <select
                  value={form.propertyType}
                  onChange={(e) => setForm({ ...form, propertyType: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] bg-white px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                >
                  <option>Independent House / Villa</option>
                  <option>Apartment / Flat</option>
                  <option>Commercial Building / Office</option>
                  <option>Retail / Clinic</option>
                  <option>Industrial / Warehouse</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Building Condition</label>
                <select
                  value={form.buildingCondition}
                  onChange={(e) =>
                    setForm({ ...form, buildingCondition: e.target.value as 'New Plot' | 'Existing Building' })
                  }
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] bg-white px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                >
                  <option value="New Plot">New Plot</option>
                  <option value="Existing Building">Existing Building</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Building Location / Locality *</label>
              <input
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. Adyar, Velachery, Anna Nagar, ECR"
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
            <div className="grid gap-5 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Plot Area (sq.ft)</label>
                <input
                  type="number"
                  min={0}
                  value={form.plotAreaSqFt}
                  onChange={(e) => setForm({ ...form, plotAreaSqFt: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono tabular-nums focus:border-[#B85C38] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Built-Up Area (sq.ft)</label>
                <input
                  type="number"
                  min={0}
                  value={form.builtUpAreaSqFt}
                  onChange={(e) => setForm({ ...form, builtUpAreaSqFt: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono tabular-nums focus:border-[#B85C38] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Number of Floors</label>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={form.floors}
                  onChange={(e) => setForm({ ...form, floors: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm font-mono tabular-nums focus:border-[#B85C38] focus:outline-none"
                />
              </div>
            </div>
            <div className="border-t border-[#E4DFD8] pt-5">
              <SiteLocationMap
                value={siteCoordinates}
                onChange={setSiteCoordinates}
                editable
                label="Pin Construction Site Location"
                heightClass="h-[300px]"
              />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-5">
            <h2 className="font-display text-2xl font-medium text-[#1C1B19]">3. Project requirements</h2>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Work Description * (min. 3 characters)</label>
              <textarea
                rows={4}
                value={form.workDescription}
                onChange={(e) => setForm({ ...form, workDescription: e.target.value })}
                placeholder="e.g. 2 BHK, kitchen remodel, roof waterproofing, or full villa details..."
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
            <div className="grid gap-5 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Material Specification</label>
                <select
                  value={form.materialPreference}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      materialPreference: e.target.value as 'Standard' | 'Premium' | 'Architectural Bespoke',
                    })
                  }
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] bg-white px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                >
                  <option value="Standard">Standard</option>
                  <option value="Premium">Premium</option>
                  <option value="Architectural Bespoke">Architectural Bespoke</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Preferred Timeline</label>
                <select
                  value={form.timeline}
                  onChange={(e) => setForm({ ...form, timeline: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] bg-white px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                >
                  <option>1 - 3 months</option>
                  <option>3 - 6 months</option>
                  <option>6 - 12 months</option>
                  <option>12+ months</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Indicative Budget Range</label>
                <select
                  value={form.budgetRange}
                  onChange={(e) => setForm({ ...form, budgetRange: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] bg-white px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                >
                  <option>Under ₹10L</option>
                  <option>₹10L – ₹25L</option>
                  <option>₹25L – ₹40L</option>
                  <option>₹40L – ₹80L</option>
                  <option>₹80L – ₹1.5Cr</option>
                  <option>Above ₹1.5Cr</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Additional Requirements</label>
              <textarea
                rows={2}
                value={form.additionalRequirements}
                onChange={(e) => setForm({ ...form, additionalRequirements: e.target.value })}
                placeholder="Vaastu notes, rainwater harvesting, lift shaft, EV charging, society work hours..."
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <h2 className="font-display text-2xl font-medium text-[#1C1B19]">4. Customer details</h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Full Name *</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Mobile Number *</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="10-digit Indian mobile number"
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Email Address *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#1C1B19]">Site Address *</label>
              <textarea
                rows={3}
                value={form.siteAddress}
                onChange={(e) => setForm({ ...form, siteAddress: e.target.value })}
                placeholder="Door no, street, locality, landmark, pincode"
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
              />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-6">
            <h2 className="font-display text-2xl font-medium text-[#1C1B19]">5. Review &amp; submit request</h2>
            <dl className="grid gap-4 border-y border-[#E4DFD8] py-6 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-[#6A645B]">Selected Service</dt>
                <dd className="mt-1 font-medium text-[#1C1B19]">{form.selectedServiceTitle}</dd>
              </div>
              <div>
                <dt className="text-xs text-[#6A645B]">Location &amp; Type</dt>
                <dd className="mt-1 font-medium text-[#1C1B19]">
                  {form.location} · {form.propertyType}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6A645B]">Area &amp; Floors</dt>
                <dd className="mt-1 font-mono text-[#1C1B19]">
                  {form.builtUpAreaSqFt} sq.ft · {form.floors} floor(s)
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6A645B]">Material &amp; Budget</dt>
                <dd className="mt-1 text-[#1C1B19]">
                  {form.materialPreference} · {form.budgetRange}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6A645B]">Contact</dt>
                <dd className="mt-1 text-[#1C1B19]">
                  {form.name} · {form.email} · {form.phone}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-[#6A645B]">Plans &amp; Site Photos</dt>
                <dd className="mt-1 text-[#1C1B19]">Share directly on WhatsApp after submitting</dd>
              </div>
            </dl>
            <p className="text-xs leading-relaxed text-[#6A645B]">
              By submitting this request, your details are saved privately in our Admin Console for engineering review.
              You will also get a WhatsApp option on the next screen to attach site photos or floor plans directly.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-6 flex flex-col gap-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <a
              href={directWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#1C1B19] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#B85C38]"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Send on WhatsApp
            </a>
          </div>
        )}

        <div className="mt-8 flex items-center justify-between border-t border-[#E4DFD8] pt-6">
          <button
            type="button"
            disabled={step === 0}
            onClick={() => {
              setError('');
              setStep((s) => Math.max(0, s - 1));
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4CEC4] px-4 py-2.5 text-sm font-medium text-[#1C1B19] disabled:opacity-40"
          >
            <ArrowLeft className="h-4 w-4" />
            Previous
          </button>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#1C1B19] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#B85C38]"
            >
              Continue
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-900 hover:bg-emerald-100 disabled:opacity-50"
              >
                <MessageCircle className="h-4 w-4 text-emerald-700" />
                {submitting ? 'Saving...' : 'Save & Send on WhatsApp'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleSubmit(false)}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#B85C38] px-6 py-2.5 text-sm font-medium text-white hover:bg-[#944628] disabled:opacity-50"
              >
                {submitting ? 'Saving booking...' : 'Submit Booking Request'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
