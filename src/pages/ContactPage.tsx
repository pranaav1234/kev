import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { DEFAULT_CHENNAI_COORDS, SiteLocationMap } from '../components/SiteLocationMap';
import { useAuth } from '../context/AuthContext';
import { isQuotaExceededError } from '../services/firebase';
import { createContactMessageInFirestore } from '../services/firestoreData';
import { buildWhatsappUrl } from '../utils/format';

interface ContactFormValues {
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
}

export function ContactPage() {
  const { siteContent } = useAuth();
  const [status, setStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { isSubmitting, errors },
  } = useForm<ContactFormValues>();

  const watched = watch();
  const waMessage = [
    `Hello ${siteContent?.companyName || 'Kaveri Buildcraft'}, I would like to schedule a site consultation.`,
    watched.name ? `Name: ${watched.name}` : '',
    watched.phone ? `Phone: ${watched.phone}` : '',
    watched.subject ? `Subject: ${watched.subject}` : '',
    watched.message ? `Message: ${watched.message}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const onSubmit = async (data: ContactFormValues) => {
    setStatus(null);
    try {
      await createContactMessageInFirestore(data);
      setStatus({
        type: 'ok',
        text: 'Thank you! Your message has been sent privately to our engineering desk. We will respond shortly.',
      });
      reset();
    } catch (err) {
      setStatus({
        type: 'err',
        text: isQuotaExceededError(err)
          ? 'Daily message limit reached. Please use WhatsApp below to message our team immediately.'
          : 'Could not send your message right now. Please check your details and connection, or message us on WhatsApp.',
      });
    }
  };

  const waUrl = buildWhatsappUrl(siteContent?.whatsappNumber || '918825898977', waMessage);

  return (
    <div className="mx-auto max-w-[1320px] px-6 py-16 lg:px-10">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wide text-[#B85C38]">Contact</p>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-[#1C1B19]">
          Speak with our engineering desk
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-[#5A544C]">
          Visit our Adyar studio, message us on WhatsApp, or write in with your plot or renovation details.
        </p>
      </div>

      <div className="mt-12 grid gap-12 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-5">
          <div className="space-y-6 border-b border-[#E4DFD8] pb-8 text-sm">
            <div className="flex items-start gap-3">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#B85C38]" />
              <div>
                <div className="font-semibold text-[#1C1B19]">Office Address</div>
                <p className="mt-1 text-[#5A544C]">{siteContent?.address}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#B85C38]" />
              <div>
                <div className="font-semibold text-[#1C1B19]">Phone</div>
                <p className="mt-1 tabular-nums text-[#5A544C]">{siteContent?.phone}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#B85C38]" />
              <div>
                <div className="font-semibold text-[#1C1B19]">Email</div>
                <p className="mt-1 text-[#5A544C]">{siteContent?.email}</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#B85C38]" />
              <div>
                <div className="font-semibold text-[#1C1B19]">Office Hours</div>
                <p className="mt-1 text-[#5A544C]">{siteContent?.officeHours}</p>
              </div>
            </div>
          </div>

          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-md bg-[#1C1B19] px-5 py-3 text-sm font-medium text-white hover:bg-[#B85C38]"
          >
            <MessageCircle className="h-4 w-4" />
            Start WhatsApp Conversation
          </a>

          <SiteLocationMap
            value={DEFAULT_CHENNAI_COORDS}
            label="Kaveri Buildcraft Office · Adyar"
            heightClass="h-[260px]"
          />
        </div>

        <div className="lg:col-span-7">
          <form onSubmit={handleSubmit(onSubmit)} className="rounded-lg border border-[#E4DFD8] bg-[#FFFFFF] p-8">
            <h2 className="font-display text-2xl font-medium text-[#1C1B19]">Send a message</h2>
            <p className="mt-1 text-sm text-[#5A544C]">For itemised estimates, use our multi-step quotation request.</p>

            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Full Name</label>
                <input
                  {...register('name', { required: true, minLength: 2 })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                  placeholder="Your name"
                />
                {errors.name && <p className="mt-1 text-xs text-red-700">Name is required.</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Mobile Number</label>
                <input
                  {...register('phone', { required: true, minLength: 7 })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                  placeholder="10-digit mobile number"
                />
                {errors.phone && <p className="mt-1 text-xs text-red-700">Valid phone number is required.</p>}
              </div>
            </div>

            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Email Address</label>
                <input
                  type="email"
                  {...register('email', { required: true })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                  placeholder="you@example.com"
                />
                {errors.email && <p className="mt-1 text-xs text-red-700">Valid email is required.</p>}
              </div>
              <div>
                <label className="block text-xs font-medium text-[#1C1B19]">Subject</label>
                <input
                  {...register('subject', { required: true, minLength: 2 })}
                  className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                  placeholder="Site visit / Renovation enquiry"
                />
                {errors.subject && <p className="mt-1 text-xs text-red-700">Subject is required.</p>}
              </div>
            </div>

            <div className="mt-5">
              <label className="block text-xs font-medium text-[#1C1B19]">Message</label>
              <textarea
                rows={5}
                {...register('message', { required: true, minLength: 10 })}
                className="mt-1.5 w-full rounded-md border border-[#D4CEC4] px-3.5 py-2.5 text-sm focus:border-[#B85C38] focus:outline-none"
                placeholder="Tell us about your location, property type, and timeline..."
              />
              {errors.message && (
                <p className="mt-1 text-xs text-red-700">Please enter at least 10 characters.</p>
              )}
            </div>

            {status && (
              <div
                className={`mt-5 rounded-md border p-3 text-sm ${
                  status.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-red-200 bg-red-50 text-red-900'
                }`}
              >
                {status.text}
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-6 rounded-md bg-[#1C1B19] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[#B85C38] disabled:opacity-50"
            >
              {isSubmitting ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
