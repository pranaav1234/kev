import rawCatalog from './staticCatalog.json';
import { Project, Review, Service, SiteContent } from '../types';

export const STATIC_SERVICES = rawCatalog.services as Service[];
export const STATIC_PROJECTS = rawCatalog.projects as Project[];
export const STATIC_REVIEWS = rawCatalog.reviews as Review[];
export const STATIC_SITE_CONTENT = rawCatalog.siteContent as SiteContent;
