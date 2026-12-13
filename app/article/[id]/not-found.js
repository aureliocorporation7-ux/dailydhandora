import Link from 'next/link';

/**
 * Uncached 404 view shown when an article ID does not exist yet or was removed.
 */
export default function ArticleNotFound() {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-white flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-4xl font-bold mb-4">लेख नहीं मिला</h1>
        <p className="text-gray-400">यह लेख उपलब्ध नहीं है।</p>
        <Link href="/" className="mt-4 inline-block text-blue-500 hover:underline">
          होम पर वापस जाएं
        </Link>
      </div>
    </div>
  );
}
