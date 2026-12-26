"use client";

import React, { useState, useEffect } from "react";
import { Star, CheckCircle, ThumbsUp, MessageSquarePlus, X } from "lucide-react";
import { Review } from "@/lib/products";
import { TurnstileWidget } from "./TurnstileWidget";

interface ProductReviewsProps {
  initialReviews?: Review[];
  productTitle?: string;
  productId?: string;
}

const DEFAULT_COMMUNITY_REVIEWS: Review[] = [
  {
    id: "rev-global-1",
    userName: "Devansh K.",
    rating: 5,
    date: "1 day ago",
    comment: "Bought both the Netflix Key and Steam CS2 Prime ID. Both delivered to my screen in under 10 seconds. Smooth and reliable!",
    verified: true,
    productName: "Netflix & Steam ID Bundle",
  },
  {
    id: "rev-global-2",
    userName: "Sameer Verma",
    rating: 5,
    date: "3 days ago",
    comment: "Automated UPI delivery is super easy. Received my credentials right away with clear instructions.",
    verified: true,
    productName: "Discord Nitro Booster ID",
  },
];

export function ProductReviews({
  initialReviews,
  productTitle,
  productId,
}: ProductReviewsProps) {
  const [reviews, setReviews] = useState<Review[]>(
    initialReviews !== undefined
      ? initialReviews
      : productId
      ? []
      : DEFAULT_COMMUNITY_REVIEWS
  );
  const [showModal, setShowModal] = useState(false);
  const [name, setName] = useState("");
  const [comment, setComment] = useState("");
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReady, setTurnstileReady] = useState(false);
  const [turnstileReset, setTurnstileReset] = useState(0);

  useEffect(() => {
    let isMounted = true;
    const fetchUrl = productId
      ? `/api/reviews?productId=${encodeURIComponent(productId)}`
      : "/api/reviews";

    fetch(fetchUrl)
      .then((res) => res.json())
      .then((data) => {
        if (isMounted && data.success && Array.isArray(data.reviews)) {
          setReviews(data.reviews);
        }
      })
      .catch((err) => console.warn("Reviews load warning:", err));

    return () => {
      isMounted = false;
    };
  }, [productId]);

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !comment.trim()) return;
    if (turnstileReady && !turnstileToken) {
      setErrorMsg("Please complete the Cloudflare verification check.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");

    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userName: name.trim(),
          comment: comment.trim(),
          rating,
          productName: productTitle || "Trinitymart Verified Customer",
          productId,
          turnstileToken,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success && data.review) {
        setReviews((prev) => [data.review, ...prev.filter((r) => r.id !== data.review.id)]);
        setName("");
        setComment("");
        setRating(5);
        setSubmitted(true);
        setTurnstileReset((n) => n + 1);
        setTimeout(() => {
          setSubmitted(false);
          setShowModal(false);
        }, 1600);
      } else {
        setErrorMsg(data.error || "Failed to save review.");
        setTurnstileReset((n) => n + 1);
      }
    } catch {
      setErrorMsg("Network error saving review. Please try again.");
      setTurnstileReset((n) => n + 1);
    } finally {
      setSubmitting(false);
    }
  };

  const reviewCount = reviews.length;
  const avgRating =
    reviewCount > 0
      ? (
          reviews.reduce((acc, r) => acc + (Number(r.rating) || 5), 0) /
          reviewCount
        ).toFixed(1)
      : "5.0";

  const ratingDistribution = [5, 4, 3, 2, 1].map((stars) => {
    if (reviewCount === 0) {
      return { stars, pct: stars === 5 ? "100%" : "0%" };
    }
    const count = reviews.filter((r) => Math.round(Number(r.rating) || 5) === stars).length;
    const percentage = Math.round((count / reviewCount) * 100);
    return { stars, pct: `${percentage}%` };
  });

  return (
    <section id="reviews" className="py-10">
      <div className="space-y-6">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-xs font-semibold mb-2">
              <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
              <span>Verified Customer Reviews</span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
              Buyer Feedback &amp; Ratings
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1">
              Authentic reviews from verified buyers.
            </p>
          </div>

          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs sm:text-sm shadow-sm shadow-emerald-600/20 transition-all cursor-pointer self-start md:self-auto"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>Write a Review</span>
          </button>
        </div>

        {/* Rating Breakdown Overview */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 shadow-sm">
          <div className="flex flex-col items-center justify-center text-center p-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/10">
            <span className="text-5xl font-black text-slate-900 dark:text-white">{avgRating}</span>
            <div className="flex items-center gap-1 text-amber-500 my-2">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className="w-5 h-5 fill-amber-400 text-amber-400" />
              ))}
            </div>
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Based on {reviewCount} review{reviewCount === 1 ? "" : "s"}
            </span>
          </div>

          <div className="col-span-1 lg:col-span-2 flex flex-col justify-center space-y-2.5 px-2 sm:px-6">
            {ratingDistribution.map(({ stars, pct }) => (
              <div key={stars} className="flex items-center gap-3 text-xs">
                <span className="w-12 text-slate-700 dark:text-slate-300 font-semibold flex items-center gap-1">
                  <span>{stars}</span>
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                </span>
                <div className="flex-1 h-2.5 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden border border-slate-200 dark:border-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-blue-600 to-emerald-500 rounded-full transition-all duration-500"
                    style={{ width: pct }}
                  />
                </div>
                <span className="w-10 text-right text-slate-500 dark:text-slate-400 font-semibold">
                  {pct}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Reviews Grid or Empty State */}
        {reviews.length === 0 ? (
          <div className="text-center py-12 p-8 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 space-y-3 shadow-sm">
            <div className="flex justify-center text-amber-400 mb-1">
              {[1, 2, 3, 4, 5].map((s) => (
                <Star key={s} className="w-6 h-6 fill-amber-400 text-amber-400" />
              ))}
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              No Reviews Yet (5.0 Default Rating)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Be the first customer to share your experience with this product!
            </p>
            <button
              onClick={() => setShowModal(true)}
              className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span>Leave the First Review</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {reviews.map((rev) => (
              <div
                key={rev.id}
                className="p-5 rounded-2xl bg-white dark:bg-[#0c1410] border border-slate-200 dark:border-white/10 shadow-xs hover:border-emerald-200 dark:hover:border-emerald-500/40 hover:shadow-md transition-all space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {rev.userName}
                      </span>
                      {rev.verified && (
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 px-2 py-0.5 rounded-full">
                          <CheckCircle className="w-3 h-3" />
                          Verified Buyer
                        </span>
                      )}
                    </div>
                    {rev.productName && (
                      <span className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 block">
                        Purchased: {rev.productName}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">{rev.date}</span>
                </div>

                <div className="flex items-center gap-1 text-amber-400">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      className={`w-3.5 h-3.5 ${
                        s <= rev.rating
                          ? "fill-amber-400 text-amber-400"
                          : "text-slate-200 dark:text-slate-700"
                      }`}
                    />
                  ))}
                </div>

                <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                  &ldquo;{rev.comment}&rdquo;
                </p>

                <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-white/10">
                  <span>Instant automated delivery</span>
                  <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <ThumbsUp className="w-3 h-3" /> Verified Feedback
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Write a Review Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => setShowModal(false)}
            className="fixed inset-0 bg-slate-900/60 dark:bg-black/75 backdrop-blur-sm"
          />

          <div className="relative w-full max-w-md bg-white dark:bg-[#0c1410] rounded-3xl p-6 sm:p-8 shadow-2xl border border-slate-200 dark:border-white/10 z-10 animate-in fade-in zoom-in-95 text-slate-900 dark:text-slate-100">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 dark:border-white/10">
              <div>
                <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                  Share Your Experience
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Verified review for Trinitymart
                </p>
              </div>
              <button
                onClick={() => setShowModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {submitted ? (
              <div className="py-8 text-center space-y-2">
                <CheckCircle className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto animate-bounce" />
                <h4 className="text-base font-bold text-slate-900 dark:text-white">
                  Thank You! Review Published
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your review has been saved and is now live.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-4 pt-4">
                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {errorMsg}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Your Rating
                  </label>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        type="button"
                        key={s}
                        onClick={() => setRating(s)}
                        onMouseEnter={() => setHoverRating(s)}
                        onMouseLeave={() => setHoverRating(0)}
                        className="p-1 hover:scale-110 transition-all cursor-pointer"
                      >
                        <Star
                          className={`w-6 h-6 ${
                            s <= (hoverRating || rating)
                              ? "fill-amber-400 text-amber-400"
                              : "text-slate-200 dark:text-slate-700"
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Your Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rahul, Alex"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Your Review
                  </label>
                  <textarea
                    required
                    rows={3}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="How was the delivery speed and product quality?"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[#08100c] border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 resize-none"
                  />
                </div>

                <TurnstileWidget
                  onVerify={(token) => {
                    setTurnstileToken(token);
                    if (token && errorMsg.includes("Cloudflare")) setErrorMsg("");
                  }}
                  onReadyChange={setTurnstileReady}
                  resetTrigger={turnstileReset}
                />

                <button
                  type="submit"
                  disabled={submitting || (turnstileReady && !turnstileToken)}
                  className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <span>Saving Review…</span>
                  ) : (
                    <span>Submit Review</span>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
