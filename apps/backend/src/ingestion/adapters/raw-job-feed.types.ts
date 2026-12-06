export interface RawJobFeedItem {
  externalId: string;
  sourceUrl: string;
  title: string;
  company: string;
  employmentType?: string;
  locationFormat?: string;
  country?: string;
  city?: string;
  publishedAt?: string;
  salary?: string;
  description?: string;
}
