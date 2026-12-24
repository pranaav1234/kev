import React, { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, MessageCircle, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { buildWhatsappUrl } from '../utils/format';

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, siteContent } = useAuth();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const companyName = siteContent?.companyName || 'Kaveri Buildcraft';
  const adminHref = user?.role === 'admin' || user?.role === 'staff' ? '/admin' : '/admin/login';

  const isActive = (path: string) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path);

  const navLinks = [
    { to: '/', label: 'Home' },
    { to: '/services', label: 'Services' },
    { to: '/projects', label: 'Projects' },
    { to: '/about', label: 'About' },
    { to: '/contact', label: 'Contact' },
    { to: adminHref, label: 'Admin' },
  ];

  const waUrl = buildWhatsappUrl(
    siteContent?.whatsappNumber || '918825898977',
    'Hello Kaveri Buildcraft, I would like to discuss a construction or renovation project.'
  );

  const isAdminArea = location.pathname.startsWith('/admin');

  if (isAdminArea) {
    return <div className="min-h-screen bg-[#F5F3EF] text-[#1C1B19]">{children}</div>;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F5F2] text-[#1C1B19]">
      {/* Top Bar Contract: strictly 3 zones separated cleanly */}
      <header className="sticky top-0 z-40 border-b border-[#E4DFD8] bg-[#F7F5F2]/95 backdrop-blur-sm">
        <div className="mx-auto flex h-[72px] max-w-[1320px] items-center justify-between gap-6 px-6 lg:px-10">
          {/* Zone 1: Single-line Brand wordmark */}
          <Link
            to="/"
            onClick={() => setMobileOpen(false)}
            className="font-display text-xl font-medium tracking-tight text-[#1C1B19] whitespace-nowrap shrink-0"
          >
            {companyName}
          </Link>

          {/* Zone 2: Clean single-line nav links including separate Home and Admin */}
          <nav
            className="hidden md:flex items-center gap-6 lg:gap-7 text-sm font-medium text-[#5A544C]"
            aria-label="Primary navigation"
          >
            {navLinks.map((link) => (
              <Link
                key={link.label}
                to={link.to}
                className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#1C1B19] ${
                  (link.label === 'Admin' ? location.pathname.startsWith('/admin') : isActive(link.to))
                    ? 'text-[#1C1B19] underline underline-offset-8 decoration-[#B85C38]'
                    : ''
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/quote"
              className="hidden sm:inline-flex items-center justify-center rounded-md bg-[#1C1B19] px-5 py-2.5 text-sm font-medium text-[#F7F5F2] transition-colors hover:bg-[#B85C38] whitespace-nowrap shrink-0"
            >
              Book Site Visit
            </Link>
            <button
              type="button"
              onClick={() => setMobileOpen((prev) => !prev)}
              aria-label="Toggle navigation menu"
              className="inline-flex h-10 w-10 items-center justify-center rounded-md border border-[#E4DFD8] text-[#1C1B19] md:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen && (
          <div className="border-t border-[#E4DFD8] bg-[#FFFFFF] px-6 py-4 md:hidden">
            <nav className="flex flex-col gap-3">
              {navLinks.map((link) => (
                <Link
                  key={link.label}
                  to={link.to}
                  onClick={() => setMobileOpen(false)}
                  className="py-1.5 text-base font-medium text-[#1C1B19]"
                >
                  {link.label}
                </Link>
              ))}
              <Link
                to="/quote"
                onClick={() => setMobileOpen(false)}
                className="mt-2 inline-flex items-center justify-center rounded-md bg-[#1C1B19] px-5 py-3 text-sm font-medium text-[#F7F5F2]"
              >
                Book Site Visit
              </Link>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      {/* Quiet Architectural Footer */}
      <footer className="border-t border-[#E4DFD8] bg-[#1C1B19] text-[#E9E4DC] no-print">
        <div className="mx-auto max-w-[1320px] px-6 py-16 lg:px-10">
          <div className="grid gap-12 md:grid-cols-4">
            <div className="md:col-span-2">
              <div className="font-display text-2xl font-medium tracking-tight text-white">{companyName}</div>
              <p className="mt-4 max-w-md text-sm leading-relaxed text-[#B8B1A6]">
                {siteContent?.heroSubheadline ||
                  'Residential construction, commercial structures, renovations, and architectural interiors across Chennai with itemised quotations and milestone billing.'}
              </p>
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-6 inline-flex items-center gap-2 rounded-md border border-[#3E3A34] px-4 py-2 text-sm text-[#E9E4DC] transition-colors hover:border-[#B85C38] hover:text-white"
              >
                <MessageCircle className="h-4 w-4 text-[#B85C38]" />
                WhatsApp Enquiry
              </a>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">Company</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#B8B1A6]">
                <li><Link to="/" className="hover:text-white">Home</Link></li>
                <li><Link to="/about" className="hover:text-white">About Us</Link></li>
                <li><Link to="/services" className="hover:text-white">Services</Link></li>
                <li><Link to="/projects" className="hover:text-white">Project Gallery</Link></li>
                <li><Link to="/quote" className="hover:text-white">Request Quotation</Link></li>
                <li><Link to="/contact" className="hover:text-white">Contact Office</Link></li>
              </ul>
            </div>

            <div>
              <h3 className="text-sm font-semibold text-white">Chennai Office</h3>
              <ul className="mt-4 space-y-2.5 text-sm text-[#B8B1A6]">
                <li>{siteContent?.address || 'Adyar, Chennai, Tamil Nadu 600020'}</li>
                <li className="tabular-nums">{siteContent?.phone || '+91 88258 98977'}</li>
                <li>{siteContent?.email || 'enquiries@kaveribuildcraft.in'}</li>
                <li>{siteContent?.officeHours || 'Mon – Sat · 9:30 AM – 6:30 PM'}</li>
                <li className="font-mono text-xs text-[#8D867B]">GSTIN: {siteContent?.gstNumber || '33AABCK4920F1Z5'}</li>
              </ul>
            </div>
          </div>

          <div className="mt-14 flex flex-col gap-3 border-t border-[#2E2B26] pt-6 text-xs text-[#8D867B] sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} {companyName}. All rights reserved.</p>
            <div className="flex items-center gap-6">
              <Link to="/quote" className="hover:text-white">Book Site Visit</Link>
              <Link to={adminHref} className="hover:text-white">
                Admin Login
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Floating WhatsApp Quick Chat (public pages only) */}
      <a
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Chat on WhatsApp"
        title="Chat on WhatsApp (+91 88258 98977)"
        className="fixed bottom-6 right-6 z-40 inline-flex items-center gap-2 rounded-full bg-[#1C1B19] px-4 py-3 text-xs font-medium text-white shadow-lg transition-colors hover:bg-[#B85C38] no-print"
      >
        <MessageCircle className="h-4 w-4 text-[#E6A484]" />
        <span className="hidden sm:inline">WhatsApp</span>
      </a>
    </div>
  );
}
