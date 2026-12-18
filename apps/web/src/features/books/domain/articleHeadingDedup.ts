/**
 * Compatibility re-export: heading deduplication and prose normalization now
 * live inside the deep `bookTypesettingEngine` module.
 */
export {
  getLeadingArticleHeading,
  normalizeBookArticleHtml,
  shouldSuppressArticlePageTitle,
  type LeadingArticleHeading,
} from './bookTypesettingEngine';
