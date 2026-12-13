import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Barcode,
  Camera,
  Check,
  CheckCircle2,
  Database,
  Loader2,
  Minus,
  Plus,
  Scale,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { FoodEntry, MealType, Micronutrients } from '../types/nutrition';
import { emptyMicronutrients } from '../utils/nutritionCalculator';
import { NumericDraftInput } from './NumericDraftInput';

const GRAMS_PER_OZ = 28.3495;

function gramsToOz(g: number): number {
  return Math.round((g / GRAMS_PER_OZ) * 10) / 10;
}

function ozToGrams(oz: number): number {
  return Math.round(oz * GRAMS_PER_OZ * 10) / 10;
}

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

function round2(x: number): number {
  return Math.round(x * 100) / 100;
}

function extractDataUrlParts(dataUrl: string, fallbackMime = 'image/jpeg') {
  const commaIdx = dataUrl.indexOf(',');
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : '';
  const mimeMatch = header.match(/^data:([^;]+);base64/i);
  return {
    dataUrl,
    mimeType: mimeMatch?.[1] || fallbackMime,
    base64: commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl,
  };
}

function compressImageToJpeg(
  dataUrl: string,
  maxDimension = 1280,
  quality = 0.82,
  fallbackMime = 'image/jpeg'
): Promise<{ dataUrl: string; base64: string; mimeType: string }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const srcW = img.naturalWidth || img.width;
        const srcH = img.naturalHeight || img.height;
        if (!srcW || !srcH) {
          resolve(extractDataUrlParts(dataUrl, fallbackMime));
          return;
        }
        const scale = Math.min(1, maxDimension / Math.max(srcW, srcH));
        const targetW = Math.max(1, Math.round(srcW * scale));
        const targetH = Math.max(1, Math.round(srcH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(extractDataUrlParts(dataUrl, fallbackMime));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressedUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(extractDataUrlParts(compressedUrl, 'image/jpeg'));
      } catch {
        resolve(extractDataUrlParts(dataUrl, fallbackMime));
      }
    };
    img.onerror = () => {
      resolve(extractDataUrlParts(dataUrl, fallbackMime));
    };
    img.src = dataUrl;
  });
}

async function safeParseJsonResponse(resp: Response): Promise<Record<string, unknown>> {
  const text = await resp.text();
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    if (resp.status === 413) {
      return { error: 'Photo is too large to upload. Try a closer or lower-resolution photo.' };
    }
    const isHtml = /<!doctype|<html|<head|<script/i.test(text);
    if (isHtml) {
      if (resp.status === 504 || resp.status === 502) {
        return {
          error: 'Meal analysis timed out. Tap Analyze again, or search directly in the USDA Database tab.',
        };
      }
      return { error: `Server temporarily unavailable (${resp.status}). Please try again.` };
    }
    const cleanText = text.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return {
      error: cleanText.slice(0, 140) || `Server error (${resp.status})`,
    };
  }
}

interface ScannerIngredient {
  id: string;
  name: string;
  usdaQuery: string;
  grams: number;
  baseGrams: number;
  included: boolean;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  micros: Micronutrients;
  source: 'usda_verified' | 'ai_calibrated';
  matchedUsdaName?: string;
}

interface ScannerFoodResult {
  id: string;
  name: string;
  brand?: string;
  servingSize: string;
  servingGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sugar: number;
  micros: Micronutrients;
  source: 'usda' | 'openfoodfacts' | 'ai';
  confidence?: string;
  notes?: string;
  ingredients?: ScannerIngredient[];
  usdaVerifiedCount?: number;
  totalIngredients?: number;
}

function scaleFoodByRatio(
  item: ScannerFoodResult,
  ratio: number,
  nextServingSize?: string,
  nextGrams?: number
): ScannerFoodResult {
  const safeRatio = Math.max(0.01, ratio);
  const scaledMicros = emptyMicronutrients();
  (Object.keys(scaledMicros) as Array<keyof Micronutrients>).forEach((k) => {
    const small = k === 'vitaminB1' || k === 'vitaminB2' || k === 'vitaminB6' || k === 'vitaminB12';
    const raw = (item.micros?.[k] || 0) * safeRatio;
    scaledMicros[k] = small ? round2(raw) : round1(raw);
  });

  const grams = Math.max(1, Math.round(nextGrams ?? (item.servingGrams || 100) * safeRatio));
  return {
    ...item,
    servingGrams: grams,
    servingSize: nextServingSize || `${grams}g (${gramsToOz(grams)} oz)`,
    calories: Math.round(item.calories * safeRatio),
    protein: round1(item.protein * safeRatio),
    carbs: round1(item.carbs * safeRatio),
    fat: round1(item.fat * safeRatio),
    fiber: round1(item.fiber * safeRatio),
    sugar: round1(item.sugar * safeRatio),
    micros: scaledMicros,
  };
}

interface FoodScannerViewProps {
  defaultMeal: MealType;
  onLogFood: (entry: Omit<FoodEntry, 'id' | 'loggedAt'>) => void;
  onBackToDailyLog: () => void;
}

const MEAL_OPTIONS: { id: MealType; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
];

const DISH_CATEGORIES = [
  'Auto',
  'Mixed Plate',
  'Bowl / Salad',
  'Pasta / Rice',
  'Burger / Sandwich',
  'Tacos / Wrap',
  'Soup / Curry',
  'Breakfast',
  'Smoothie / Drink',
  'Snack / Dessert',
] as const;

const PREP_STYLES = [
  'Home-cooked',
  'Restaurant',
  'Grilled / Baked',
  'Air-Fried',
  'Pan-Fried / Oil',
  'Deep-Fried',
  'Light / Sugar-Free',
  'Lean / Plant Swap',
] as const;

export function FoodScannerView({
  defaultMeal,
  onLogFood,
  onBackToDailyLog,
}: FoodScannerViewProps) {
  const [mode, setMode] = useState<'ai' | 'usda' | 'barcode'>('ai');
  const [selectedMeal, setSelectedMeal] = useState<MealType>(defaultMeal);

  // Shared display weight unit (g or oz)
  const [weightUnit, setWeightUnit] = useState<'g' | 'oz'>('g');

  // AI Photo + Text + Context state
  const [mealText, setMealText] = useState('');
  const [dishCategory, setDishCategory] = useState<string>('Auto');
  const [prepStyles, setPrepStyles] = useState<string[]>([]);
  const [knownWeight, setKnownWeight] = useState<number>(0);
  const [knownWeightUnit, setKnownWeightUnit] = useState<'g' | 'oz'>('oz');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string>('image/jpeg');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<ScannerFoodResult | null>(null);
  const [aiServings, setAiServings] = useState(1);
  const [aiIngredients, setAiIngredients] = useState<ScannerIngredient[]>([]);
  const [showAllMicros, setShowAllMicros] = useState(true);
  const [mealCameraActive, setMealCameraActive] = useState(false);
  const mealVideoRef = useRef<HTMLVideoElement | null>(null);
  const mealStreamRef = useRef<MediaStream | null>(null);

  // USDA Search state
  const [usdaQuery, setUsdaQuery] = useState('');
  const [usdaLoading, setUsdaLoading] = useState(false);
  const [usdaError, setUsdaError] = useState<string | null>(null);
  const [usdaResults, setUsdaResults] = useState<ScannerFoodResult[]>([]);
  const [usdaCustomGrams, setUsdaCustomGrams] = useState<Record<string, number>>({});

  // Barcode state
  const [upcInput, setUpcInput] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [barcodeResult, setBarcodeResult] = useState<ScannerFoodResult | null>(null);
  const [barcodeMode, setBarcodeMode] = useState<'g' | 'oz' | 'servings'>('g');
  const [barcodeGrams, setBarcodeGrams] = useState<number>(100);
  const [barcodeServings, setBarcodeServings] = useState<number>(1);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorTimerRef = useRef<number | null>(null);

  const [loggedToast, setLoggedToast] = useState<string | null>(null);
  const usdaSearchCacheRef = useRef<Map<string, ScannerFoodResult[]>>(new Map());
  const barcodeCacheRef = useRef<Map<string, ScannerFoodResult>>(new Map());

  useEffect(() => {
    setSelectedMeal(defaultMeal);
  }, [defaultMeal]);

  const stopMealCamera = () => {
    if (mealStreamRef.current) {
      mealStreamRef.current.getTracks().forEach((t) => t.stop());
      mealStreamRef.current = null;
    }
    setMealCameraActive(false);
  };

  const stopCamera = () => {
    if (detectorTimerRef.current) {
      window.clearInterval(detectorTimerRef.current);
      detectorTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
      stopMealCamera();
    };
  }, []);

  const togglePrepStyle = (style: string) => {
    setPrepStyles((prev) =>
      prev.includes(style) ? prev.filter((s) => s !== style) : [...prev, style]
    );
  };

  const handleImageUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    stopMealCamera();
    setAiError(null);
    const reader = new FileReader();
    reader.onload = async () => {
      const rawUrl = String(reader.result || '');
      const compressed = await compressImageToJpeg(rawUrl, 896, 0.76, file.type || 'image/jpeg');
      setImagePreview(compressed.dataUrl);
      setImageMime(compressed.mimeType);
      setImageBase64(compressed.base64);
    };
    reader.readAsDataURL(file);
  };

  const startMealCamera = async () => {
    setAiError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      mealStreamRef.current = stream;
      setMealCameraActive(true);
      setTimeout(() => {
        if (mealVideoRef.current) {
          mealVideoRef.current.srcObject = stream;
          mealVideoRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setAiError('Camera unavailable. Upload a meal photo or describe your food in text.');
      setMealCameraActive(false);
    }
  };

  const captureMealPhoto = () => {
    if (!mealVideoRef.current) return;
    const video = mealVideoRef.current;
    const srcW = video.videoWidth || 800;
    const srcH = video.videoHeight || 600;
    const scale = Math.min(1, 896 / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.76);
    setImagePreview(dataUrl);
    setImageMime('image/jpeg');
    setImageBase64(dataUrl.split(',')[1] || '');
    stopMealCamera();
  };

  const runAiAnalysis = async () => {
    setAiError(null);
    setAiLoading(true);
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 14000);
    try {
      const resp = await fetch('/api/ai/analyze-meal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text: mealText.trim(),
          imageBase64: imageBase64 || undefined,
          mimeType: imageBase64 ? imageMime : undefined,
          foodContext: {
            dishCategory,
            prepStyles,
            knownWeightValue: knownWeight > 0 ? knownWeight : 0,
            knownWeightUnit,
          },
        }),
      });
      const data = await safeParseJsonResponse(resp);
      if (!resp.ok || !data.item) {
        setAiError(typeof data.error === 'string' && data.error ? data.error : 'Failed to analyze meal.');
        return;
      }
      const item = data.item as ScannerFoodResult;
      const ingList: ScannerIngredient[] = (item.ingredients || []).map((ing) => ({
        ...ing,
        baseGrams: Math.max(1, ing.grams),
        included: true,
      }));
      setAiResult(item);
      setAiIngredients(ingList);
      setAiServings(1);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setAiError('Analysis took too long—please tap Analyze again.');
      } else {
        setAiError('Network error while analyzing meal. Please check your connection and try again.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      setAiLoading(false);
    }
  };

  // Live precision aggregation whenever user adjusts any ingredient gram/oz weight or toggles it
  const liveAiTotals = useMemo(() => {
    if (!aiResult) return null;
    if (aiIngredients.length === 0) return aiResult;

    const micros = emptyMicronutrients();
    let grams = 0;
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let fiber = 0;
    let sugar = 0;

    for (const ing of aiIngredients) {
      if (!ing.included) continue;
      const ratio = ing.baseGrams > 0 ? ing.grams / ing.baseGrams : 1;
      grams += ing.grams;
      calories += ing.calories * ratio;
      protein += ing.protein * ratio;
      carbs += ing.carbs * ratio;
      fat += ing.fat * ratio;
      fiber += ing.fiber * ratio;
      sugar += ing.sugar * ratio;
      (Object.keys(micros) as Array<keyof Micronutrients>).forEach((k) => {
        micros[k] += (ing.micros[k] || 0) * ratio;
      });
    }

    (Object.keys(micros) as Array<keyof Micronutrients>).forEach((k) => {
      const small = k === 'vitaminB1' || k === 'vitaminB2' || k === 'vitaminB6' || k === 'vitaminB12';
      micros[k] = small ? round2(micros[k]) : round1(micros[k]);
    });

    const activeCount = aiIngredients.filter((i) => i.included).length;
    const safeGrams = Math.max(1, Math.round(grams));

    return {
      ...aiResult,
      servingGrams: safeGrams,
      servingSize: `${safeGrams}g (${gramsToOz(safeGrams)} oz) · ${activeCount} items`,
      calories: Math.round(calories),
      protein: round1(protein),
      carbs: round1(carbs),
      fat: round1(fat),
      fiber: round1(fiber),
      sugar: round1(sugar),
      micros,
    };
  }, [aiResult, aiIngredients]);

  const setTotalAiConsumedGrams = (targetGrams: number) => {
    if (!liveAiTotals || liveAiTotals.servingGrams <= 0) return;
    const clampedGrams = Math.max(1, Math.min(5000, targetGrams));
    const ratio = clampedGrams / liveAiTotals.servingGrams;
    setAiServings(Math.max(0.05, Math.min(20, Math.round(ratio * 1000) / 1000)));
  };

  const runUsdaSearch = async () => {
    const q = usdaQuery.trim();
    if (!q) return;
    const cacheKey = q.toLowerCase();
    const cachedItems = usdaSearchCacheRef.current.get(cacheKey);
    if (cachedItems) {
      setUsdaError(null);
      setUsdaResults(cachedItems);
      const initialWeights: Record<string, number> = {};
      for (const item of cachedItems) {
        initialWeights[item.id] = Math.max(1, item.servingGrams || 100);
      }
      setUsdaCustomGrams(initialWeights);
      return;
    }

    setUsdaError(null);
    setUsdaLoading(true);
    try {
      const resp = await fetch(`/api/usda/search?q=${encodeURIComponent(q)}`);
      const data = await safeParseJsonResponse(resp);
      if (!resp.ok) {
        setUsdaError(typeof data.error === 'string' && data.error ? data.error : 'USDA search failed.');
        setUsdaResults([]);
        return;
      }
      const items = (Array.isArray(data.items) ? data.items : []) as ScannerFoodResult[];
      usdaSearchCacheRef.current.set(cacheKey, items);
      setUsdaResults(items);
      const initialWeights: Record<string, number> = {};
      for (const item of items) {
        initialWeights[item.id] = Math.max(1, item.servingGrams || 100);
      }
      setUsdaCustomGrams(initialWeights);
    } catch {
      setUsdaError('Network error reaching USDA FoodData Central.');
    } finally {
      setUsdaLoading(false);
    }
  };

  const lookupBarcode = async (code: string) => {
    const clean = code.replace(/\D/g, '');
    if (!clean) {
      setBarcodeError('Enter a valid numeric UPC/EAN barcode.');
      return;
    }
    setUpcInput(clean);
    const cachedItem = barcodeCacheRef.current.get(clean);
    if (cachedItem) {
      setBarcodeError(null);
      setBarcodeResult(cachedItem);
      setBarcodeGrams(Math.max(1, cachedItem.servingGrams || 100));
      setBarcodeServings(1);
      setBarcodeMode(weightUnit);
      return;
    }

    setBarcodeError(null);
    setBarcodeLoading(true);
    try {
      const resp = await fetch(`/api/usda/barcode?upc=${encodeURIComponent(clean)}`);
      const data = await safeParseJsonResponse(resp);
      if (!resp.ok || !data.item) {
        setBarcodeError(typeof data.error === 'string' && data.error ? data.error : 'Barcode not found.');
        setBarcodeResult(null);
        return;
      }
      const item = data.item as ScannerFoodResult;
      barcodeCacheRef.current.set(clean, item);
      setBarcodeResult(item);
      setBarcodeGrams(Math.max(1, item.servingGrams || 100));
      setBarcodeServings(1);
      setBarcodeMode(weightUnit);
    } catch {
      setBarcodeError('Network error looking up barcode.');
    } finally {
      setBarcodeLoading(false);
    }
  };

  const startBarcodeCamera = async () => {
    setBarcodeError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 60);

      const win = window as unknown as {
        BarcodeDetector?: new (opts: { formats: string[] }) => {
          detect: (src: HTMLVideoElement) => Promise<Array<{ rawValue: string }>>;
        };
      };

      if (win.BarcodeDetector) {
        const detector = new win.BarcodeDetector({
          formats: ['upc_a', 'upc_e', 'ean_13', 'ean_8', 'code_128'],
        });
        detectorTimerRef.current = window.setInterval(async () => {
          if (!videoRef.current || videoRef.current.readyState < 2) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              const found = codes[0].rawValue;
              stopCamera();
              lookupBarcode(found);
            }
          } catch {
            // ignore frame read errors
          }
        }, 450);
      }
    } catch {
      setBarcodeError('Camera permission unavailable. You can type the UPC digits directly.');
      setCameraActive(false);
    }
  };

  const snapBarcodeWithAi = async () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const srcW = video.videoWidth || 640;
    const srcH = video.videoHeight || 480;
    const scale = Math.min(1, 768 / Math.max(srcW, srcH));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.76);
    const base64 = dataUrl.split(',')[1];
    setBarcodeLoading(true);
    setBarcodeError(null);
    try {
      const resp = await fetch('/api/ai/read-barcode', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: base64, mimeType: 'image/jpeg' }),
      });
      const data = await safeParseJsonResponse(resp);
      const barcode = typeof data.barcode === 'string' ? data.barcode : '';
      if (!resp.ok || !barcode) {
        setBarcodeError(
          typeof data.error === 'string' && data.error
            ? data.error
            : 'Could not detect barcode digits. Try closer focus or manual entry.'
        );
        setBarcodeLoading(false);
        return;
      }
      stopCamera();
      await lookupBarcode(barcode);
    } catch {
      setBarcodeError('Failed to read barcode frame.');
      setBarcodeLoading(false);
    }
  };

  const commitFood = (item: ScannerFoodResult, servings = 1) => {
    onLogFood({
      name: item.name,
      brand: item.brand,
      meal: selectedMeal,
      servingSize: item.servingSize,
      servings,
      calories: item.calories,
      protein: item.protein,
      carbs: item.carbs,
      fat: item.fat,
      fiber: item.fiber,
      sugar: item.sugar,
      micros: item.micros || emptyMicronutrients(),
      source: item.source,
    });
    setLoggedToast(`Added ${item.name} to ${selectedMeal}`);
    setTimeout(() => setLoggedToast(null), 3000);
  };

  const scaledBarcodePreview = useMemo(() => {
    if (!barcodeResult) return null;
    const baseGrams = Math.max(1, barcodeResult.servingGrams || 100);
    if (barcodeMode === 'servings') {
      const grams = Math.round(baseGrams * barcodeServings);
      return scaleFoodByRatio(
        barcodeResult,
        barcodeServings,
        `${barcodeServings}× (${grams}g / ${gramsToOz(grams)} oz)`,
        grams
      );
    }
    const ratio = barcodeGrams / baseGrams;
    return scaleFoodByRatio(
      barcodeResult,
      ratio,
      `${Math.round(barcodeGrams)}g (${gramsToOz(barcodeGrams)} oz)`,
      barcodeGrams
    );
  }, [barcodeResult, barcodeMode, barcodeGrams, barcodeServings]);

  const totalAiConsumedGrams = liveAiTotals
    ? Math.max(1, Math.round(liveAiTotals.servingGrams * aiServings))
    : 0;

  return (
    <div className="space-y-4">
      {/* Top Controls: Mode Switch + Target Meal */}
      <section className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-xl">
          {[
            { id: 'ai', label: 'AI Meal Scanner', icon: Sparkles },
            { id: 'usda', label: 'USDA Database', icon: Database },
            { id: 'barcode', label: 'Barcode Scanner', icon: Barcode },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id !== 'barcode') stopCamera();
                  if (tab.id !== 'ai') stopMealCamera();
                  setMode(tab.id as typeof mode);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  mode === tab.id
                    ? 'bg-zinc-800 text-emerald-300'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Global g / oz Switch */}
          <div className="flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-zinc-400" />
            <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg">
              {(['g', 'oz'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => setWeightUnit(unit)}
                  className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors ${
                    weightUnit === unit
                      ? 'bg-zinc-800 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400">Log to:</span>
            <div className="flex items-center gap-1 p-1 bg-zinc-900 border border-zinc-800 rounded-xl">
              {MEAL_OPTIONS.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedMeal(m.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    selectedMeal === m.id
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {loggedToast && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 rounded-xl px-4 py-2.5 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 text-emerald-400" />
            {loggedToast}
          </span>
          <button
            type="button"
            onClick={onBackToDailyLog}
            className="underline font-medium hover:text-white"
          >
            View Daily Log
          </button>
        </div>
      )}

      {/* MODE 1: USDA-Grounded AI Meal Photo & Text Analyzer */}
      {mode === 'ai' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-5 bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-100">
                  USDA-Grounded AI Nutrition Analyzer
                </h3>
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-medium text-emerald-300">
                  Ingredient + 18-Micro
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Snap a photo and describe the food types, cooking style, swaps, or known weights below—or type a meal with no photo.
              </p>
            </div>

            {/* Step 1: Photo or Camera Snap */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-medium text-zinc-200">
                  1. Meal Photo (Optional)
                </label>
                {imagePreview && (
                  <span className="text-[11px] text-emerald-400 font-medium">
                    Photo attached · Add notes below to guide AI
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="cursor-pointer px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center gap-2 transition-colors">
                  <Upload className="w-3.5 h-3.5 text-emerald-400" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                {!mealCameraActive ? (
                  <button
                    type="button"
                    onClick={startMealCamera}
                    className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center gap-2 transition-colors"
                  >
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    Snap Meal Photo
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={captureMealPhoto}
                      className="px-3 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      Capture Plate
                    </button>
                    <button
                      type="button"
                      onClick={stopMealCamera}
                      className="px-2.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-400"
                    >
                      Cancel
                    </button>
                  </>
                )}
                {imagePreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreview(null);
                      setImageBase64(null);
                    }}
                    className="text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    Remove photo
                  </button>
                )}
              </div>
              {mealCameraActive && (
                <div className="rounded-xl overflow-hidden border border-zinc-800 bg-black">
                  <video
                    ref={mealVideoRef}
                    playsInline
                    muted
                    className="w-full max-h-52 object-cover"
                  />
                </div>
              )}
              {imagePreview && !mealCameraActive && (
                <img
                  src={imagePreview}
                  alt="Meal upload preview"
                  className="max-h-44 rounded-xl border border-zinc-800 object-cover"
                />
              )}
            </div>

            {/* Step 2: Help AI Describe the Meal & Food Type */}
            <div className="space-y-3 pt-2 border-t border-zinc-800/70">
              <div>
                <label className="block text-xs font-medium text-zinc-200 mb-1.5">
                  {imageBase64
                    ? '2. Help AI Identify What Is in Your Photo'
                    : '2. Describe Your Meal & Portions'}
                </label>
                <textarea
                  rows={3}
                  value={mealText}
                  onChange={(e) => setMealText(e.target.value)}
                  placeholder={
                    imageBase64
                      ? 'e.g. Ground turkey not beef, cauliflower rice, cooked in 1 tbsp olive oil, light mayo, about 6 oz meat'
                      : 'e.g. 6 oz grilled Atlantic salmon, 180g cooked jasmine rice, 1.5 cups roasted broccoli with 1 tbsp olive oil'
                  }
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Food Type / Dish Category */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300 font-medium">What kind of food / dish?</span>
                  <span className="text-[11px] text-zinc-500">Optional</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {DISH_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setDishCategory(cat)}
                      className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border text-left truncate transition-colors ${
                        dishCategory === cat
                          ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                          : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cooking / Prep Hints */}
              <div className="space-y-1.5">
                <span className="block text-xs text-zinc-300 font-medium">
                  Cooking Style & Ingredient Swaps
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {PREP_STYLES.map((style) => {
                    const active = prepStyles.includes(style);
                    return (
                      <button
                        key={style}
                        type="button"
                        onClick={() => togglePrepStyle(style)}
                        className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                          active
                            ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                            : 'bg-zinc-900/70 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {style}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Optional Pre-Scan Total Food Weight Hint (g or oz) */}
              <div className="flex items-center justify-between gap-2 bg-zinc-900/60 border border-zinc-800 rounded-xl px-3 py-2">
                <div className="min-w-0">
                  <div className="text-xs font-medium text-zinc-200">
                    Know total food weight?
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Leave 0 to auto-estimate from photo/text
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <NumericDraftInput
                    value={knownWeight}
                    onCommit={setKnownWeight}
                    onDraftChange={setKnownWeight}
                    min={0}
                    max={5000}
                    className="w-16 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-right text-xs font-mono-num text-zinc-100 focus:outline-none focus:border-emerald-500"
                  />
                  <div className="flex items-center p-0.5 bg-zinc-950 border border-zinc-800 rounded-lg">
                    {(['oz', 'g'] as const).map((unit) => (
                      <button
                        key={unit}
                        type="button"
                        onClick={() => {
                          if (unit === knownWeightUnit) return;
                          if (knownWeight > 0) {
                            setKnownWeight(
                              unit === 'oz' ? gramsToOz(knownWeight) : ozToGrams(knownWeight)
                            );
                          }
                          setKnownWeightUnit(unit);
                        }}
                        className={`px-1.5 py-0.5 text-[11px] font-medium rounded transition-colors ${
                          knownWeightUnit === unit
                            ? 'bg-zinc-800 text-emerald-300'
                            : 'text-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {unit}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {aiError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
                {aiError}
              </div>
            )}

            <button
              type="button"
              disabled={aiLoading || (!mealText.trim() && !imageBase64)}
              onClick={runAiAnalysis}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
            >
              {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              {aiLoading
                ? 'Decomposing & Verifying via USDA...'
                : aiResult
                  ? 'Re-Analyze with Updated Notes'
                  : 'Analyze Exact Nutrition'}
            </button>
          </section>

          <section className="lg:col-span-7 bg-[#121318] border border-zinc-800/80 rounded-2xl p-4">
            {!liveAiTotals ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center text-xs text-zinc-500 px-6 space-y-2">
                <Sparkles className="w-5 h-5 text-emerald-400/70" />
                <p>
                  Ingredient-by-ingredient USDA FoodData Central verification, editable g / oz weights, macros, and all 18 micronutrients will appear here.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="text-emerald-400 font-medium inline-flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {liveAiTotals.usdaVerifiedCount
                          ? `${liveAiTotals.usdaVerifiedCount}/${liveAiTotals.totalIngredients} USDA Lab Verified`
                          : 'USDA-Calibrated AI'}
                      </span>
                      <span className="text-zinc-500">·</span>
                      <span className="text-zinc-400 capitalize">
                        {liveAiTotals.confidence || 'high'} confidence
                      </span>
                    </div>
                    <h4 className="text-lg font-semibold text-zinc-100 mt-0.5">{liveAiTotals.name}</h4>
                    <p className="text-xs text-zinc-400 font-mono-num">
                      Your portion: {totalAiConsumedGrams}g ({gramsToOz(totalAiConsumedGrams)} oz)
                    </p>
                  </div>
                  <div className="text-right font-mono-num">
                    <div className="text-2xl font-semibold text-zinc-50">
                      {Math.round(liveAiTotals.calories * aiServings)} kcal
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Atwater macro-verified
                    </div>
                  </div>
                </div>

                {liveAiTotals.notes && (
                  <p className="text-xs text-zinc-400 bg-zinc-900/60 border border-zinc-800 rounded-xl p-2.5">
                    {liveAiTotals.notes}
                  </p>
                )}

                <div className="grid grid-cols-5 gap-2 text-center">
                  {[
                    { label: 'Protein', v: liveAiTotals.protein },
                    { label: 'Carbs', v: liveAiTotals.carbs },
                    { label: 'Fat', v: liveAiTotals.fat },
                    { label: 'Fiber', v: liveAiTotals.fiber },
                    { label: 'Sugar', v: liveAiTotals.sugar },
                  ].map((m) => (
                    <div key={m.label} className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-2">
                      <div className="text-[11px] text-zinc-400">{m.label}</div>
                      <div className="text-sm font-semibold font-mono-num text-zinc-100">
                        {round1(m.v * aiServings)}g
                      </div>
                    </div>
                  ))}
                </div>

                {/* Interactive Ingredient Breakdown (adjust grams OR oz live!) */}
                {aiIngredients.length > 0 && (
                  <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-zinc-200">
                        Ingredients (Adjust g or oz per item)
                      </span>
                      <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg">
                        {(['g', 'oz'] as const).map((unit) => (
                          <button
                            key={unit}
                            type="button"
                            onClick={() => setWeightUnit(unit)}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                              weightUnit === unit
                                ? 'bg-zinc-800 text-emerald-300'
                                : 'text-zinc-500 hover:text-zinc-200'
                            }`}
                          >
                            {unit}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="divide-y divide-zinc-800/60 max-h-56 overflow-y-auto pr-1">
                      {aiIngredients.map((ing) => {
                        const ratio = ing.baseGrams > 0 ? ing.grams / ing.baseGrams : 1;
                        const displayVal =
                          weightUnit === 'oz' ? gramsToOz(ing.grams) : round1(ing.grams);
                        const stepGrams = weightUnit === 'oz' ? ozToGrams(0.5) : 10;
                        return (
                          <div
                            key={ing.id}
                            className={`py-2 flex items-center justify-between gap-2 text-xs ${
                              ing.included ? '' : 'opacity-45'
                            }`}
                          >
                            <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={ing.included}
                                onChange={() =>
                                  setAiIngredients((prev) =>
                                    prev.map((x) =>
                                      x.id === ing.id ? { ...x, included: !x.included } : x
                                    )
                                  )
                                }
                                className="rounded border-zinc-700 bg-zinc-900 text-emerald-500"
                              />
                              <div className="min-w-0">
                                <div className="text-zinc-200 font-medium truncate flex items-center gap-1.5">
                                  <span className="truncate">{ing.name}</span>
                                  {ing.source === 'usda_verified' && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] shrink-0">
                                      USDA
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-zinc-500 font-mono-num">
                                  {Math.round(ing.calories * ratio)} kcal · P{' '}
                                  {round1(ing.protein * ratio)}g · C{' '}
                                  {round1(ing.carbs * ratio)}g · F{' '}
                                  {round1(ing.fat * ratio)}g ·{' '}
                                  {weightUnit === 'oz'
                                    ? `${Math.round(ing.grams)}g`
                                    : `${gramsToOz(ing.grams)} oz`}
                                </div>
                              </div>
                            </label>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  setAiIngredients((prev) =>
                                    prev.map((x) =>
                                      x.id === ing.id
                                        ? { ...x, grams: Math.max(1, round1(x.grams - stepGrams)) }
                                        : x
                                    )
                                  )
                                }
                                className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100"
                                aria-label={`Decrease ${ing.name}`}
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <NumericDraftInput
                                value={displayVal}
                                onCommit={(val) => {
                                  const nextG =
                                    weightUnit === 'oz' ? ozToGrams(val) : Math.max(1, val);
                                  setAiIngredients((prev) =>
                                    prev.map((x) => (x.id === ing.id ? { ...x, grams: nextG } : x))
                                  );
                                }}
                                onDraftChange={(val) => {
                                  const nextG =
                                    weightUnit === 'oz' ? ozToGrams(val) : Math.max(1, val);
                                  setAiIngredients((prev) =>
                                    prev.map((x) => (x.id === ing.id ? { ...x, grams: nextG } : x))
                                  );
                                }}
                                min={weightUnit === 'oz' ? 0.1 : 1}
                                max={weightUnit === 'oz' ? 105 : 3000}
                                className="w-16 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1 text-right text-xs font-mono-num text-zinc-100"
                              />
                              <span className="text-zinc-400 text-[11px] w-4">{weightUnit}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setAiIngredients((prev) =>
                                    prev.map((x) =>
                                      x.id === ing.id
                                        ? { ...x, grams: Math.min(3000, round1(x.grams + stepGrams)) }
                                        : x
                                    )
                                  )
                                }
                                className="w-6 h-6 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 flex items-center justify-center text-zinc-400 hover:text-zinc-100"
                                aria-label={`Increase ${ing.name}`}
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Full 18-Micronutrient Breakdown */}
                <div className="bg-zinc-950/60 border border-zinc-800/80 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-200">
                      18 Micronutrients Breakdown
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowAllMicros((s) => !s)}
                      className="text-[11px] text-emerald-400 hover:underline"
                    >
                      {showAllMicros ? 'Compact view' : 'Show all 18'}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 text-xs font-mono-num text-zinc-300">
                    <span>Vit A: {round1(liveAiTotals.micros.vitaminA * aiServings)} mcg</span>
                    <span>Vit C: {round1(liveAiTotals.micros.vitaminC * aiServings)} mg</span>
                    <span>Vit D: {round1(liveAiTotals.micros.vitaminD * aiServings)} mcg</span>
                    <span>Iron: {round1(liveAiTotals.micros.iron * aiServings)} mg</span>
                    <span>Calcium: {Math.round(liveAiTotals.micros.calcium * aiServings)} mg</span>
                    <span>Potassium: {Math.round(liveAiTotals.micros.potassium * aiServings)} mg</span>
                    {showAllMicros && (
                      <>
                        <span>Vit E: {round1(liveAiTotals.micros.vitaminE * aiServings)} mg</span>
                        <span>Vit K: {round1(liveAiTotals.micros.vitaminK * aiServings)} mcg</span>
                        <span>B1 Thiamin: {round2(liveAiTotals.micros.vitaminB1 * aiServings)} mg</span>
                        <span>B2 Riboflavin: {round2(liveAiTotals.micros.vitaminB2 * aiServings)} mg</span>
                        <span>B3 Niacin: {round1(liveAiTotals.micros.vitaminB3 * aiServings)} mg</span>
                        <span>B5 Panto: {round1(liveAiTotals.micros.vitaminB5 * aiServings)} mg</span>
                        <span>B6: {round2(liveAiTotals.micros.vitaminB6 * aiServings)} mg</span>
                        <span>Folate B9: {round1(liveAiTotals.micros.folate * aiServings)} mcg</span>
                        <span>Vit B12: {round2(liveAiTotals.micros.vitaminB12 * aiServings)} mcg</span>
                        <span>Magnesium: {Math.round(liveAiTotals.micros.magnesium * aiServings)} mg</span>
                        <span>Zinc: {round1(liveAiTotals.micros.zinc * aiServings)} mg</span>
                        <span>Sodium: {Math.round(liveAiTotals.micros.sodium * aiServings)} mg</span>
                      </>
                    )}
                  </div>
                </div>

                {/* Adjust Overall Consumed Portion (g / oz / Servings) + Log */}
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5">
                      <label className="text-xs text-zinc-300 font-medium">
                        Amount having:
                      </label>
                      <NumericDraftInput
                        value={
                          weightUnit === 'oz'
                            ? gramsToOz(totalAiConsumedGrams)
                            : totalAiConsumedGrams
                        }
                        onCommit={(val) =>
                          setTotalAiConsumedGrams(weightUnit === 'oz' ? ozToGrams(val) : val)
                        }
                        onDraftChange={(val) =>
                          setTotalAiConsumedGrams(weightUnit === 'oz' ? ozToGrams(val) : val)
                        }
                        min={weightUnit === 'oz' ? 0.1 : 1}
                        max={weightUnit === 'oz' ? 180 : 5000}
                        className="w-16 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-right text-xs font-mono-num text-zinc-100"
                      />
                      <span className="text-xs text-zinc-400">{weightUnit}</span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <label className="text-xs text-zinc-400">or Servings</label>
                      <NumericDraftInput
                        value={round2(aiServings)}
                        onCommit={setAiServings}
                        onDraftChange={setAiServings}
                        min={0.1}
                        max={20}
                        className="w-14 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-right text-xs font-mono-num text-zinc-100"
                      />
                      <span className="text-xs text-zinc-500">×</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const activeCount = aiIngredients.filter((i) => i.included).length;
                      const finalGrams = Math.max(1, Math.round(liveAiTotals.servingGrams * aiServings));
                      const label =
                        activeCount > 0
                          ? `${finalGrams}g (${gramsToOz(finalGrams)} oz) · ${activeCount} items`
                          : `${finalGrams}g (${gramsToOz(finalGrams)} oz)`;
                      const scaled = scaleFoodByRatio(liveAiTotals, aiServings, label, finalGrams);
                      commitFood(scaled, 1);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors"
                  >
                    Log to {selectedMeal}
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* MODE 2: USDA FoodData Central Search */}
      {mode === 'usda' && (
        <section className="bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runUsdaSearch();
              }}
              className="flex flex-wrap gap-2 flex-1 min-w-[240px]"
            >
              <div className="relative flex-1 min-w-[220px]">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={usdaQuery}
                  onChange={(e) => setUsdaQuery(e.target.value)}
                  placeholder="Search USDA FoodData Central (e.g. chicken breast, avocado, oats)"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <button
                type="submit"
                disabled={usdaLoading || !usdaQuery.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-sm font-semibold transition-colors inline-flex items-center gap-2"
              >
                {usdaLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                Search USDA
              </button>
            </form>

            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span>Portion unit:</span>
              <div className="flex items-center p-0.5 bg-zinc-900 border border-zinc-800 rounded-lg">
                {(['g', 'oz'] as const).map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => setWeightUnit(unit)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors ${
                      weightUnit === unit
                        ? 'bg-zinc-800 text-emerald-300'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {unit}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {usdaError && (
            <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
              {usdaError}
            </div>
          )}

          {usdaResults.length === 0 && !usdaLoading ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              Search verified USDA FoodData Central foods and dial in your exact grams or oz before adding.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/60 border border-zinc-800/70 rounded-xl overflow-hidden">
              {usdaResults.map((item) => {
                const baseGrams = Math.max(1, item.servingGrams || 100);
                const chosenGrams = usdaCustomGrams[item.id] ?? baseGrams;
                const ratio = chosenGrams / baseGrams;
                const scaled = scaleFoodByRatio(
                  item,
                  ratio,
                  `${Math.round(chosenGrams)}g (${gramsToOz(chosenGrams)} oz)`,
                  chosenGrams
                );
                const displayVal =
                  weightUnit === 'oz' ? gramsToOz(chosenGrams) : Math.round(chosenGrams);

                return (
                  <div
                    key={item.id}
                    className="p-3 bg-zinc-950/40 hover:bg-zinc-900/60 flex flex-wrap items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-zinc-100 truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-zinc-400 truncate font-mono-num">
                        {item.brand ? `${item.brand} · ` : ''}
                        {Math.round(chosenGrams)}g ({gramsToOz(chosenGrams)} oz) · P{' '}
                        {scaled.protein}g · C {scaled.carbs}g · F {scaled.fat}g
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <div className="flex items-center gap-1">
                        <NumericDraftInput
                          value={displayVal}
                          onCommit={(val) => {
                            const nextG =
                              weightUnit === 'oz' ? ozToGrams(val) : Math.max(1, val);
                            setUsdaCustomGrams((prev) => ({ ...prev, [item.id]: nextG }));
                          }}
                          onDraftChange={(val) => {
                            const nextG =
                              weightUnit === 'oz' ? ozToGrams(val) : Math.max(1, val);
                            setUsdaCustomGrams((prev) => ({ ...prev, [item.id]: nextG }));
                          }}
                          min={weightUnit === 'oz' ? 0.1 : 1}
                          max={weightUnit === 'oz' ? 180 : 5000}
                          className="w-16 bg-zinc-900 border border-zinc-800 rounded-lg px-2 py-1 text-right text-xs font-mono-num text-zinc-100"
                        />
                        <span className="text-xs text-zinc-400">{weightUnit}</span>
                      </div>
                      <span className="text-sm font-mono-num font-semibold text-zinc-200 w-20 text-right">
                        {scaled.calories} kcal
                      </span>
                      <button
                        type="button"
                        onClick={() => commitFood(scaled, 1)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold transition-colors"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* MODE 3: Barcode Scanner */}
      {mode === 'barcode' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <section className="lg:col-span-6 bg-[#121318] border border-zinc-800/80 rounded-2xl p-4 space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-zinc-100">
                UPC / EAN Barcode Scanner (USDA FoodData Central)
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Scan a live product barcode with your camera or enter the UPC digits directly.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupBarcode(upcInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                inputMode="numeric"
                value={upcInput}
                onChange={(e) => setUpcInput(e.target.value)}
                placeholder="Enter UPC / EAN digits (e.g. 041220576494)"
                className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm font-mono-num text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={barcodeLoading || !upcInput.trim()}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-semibold transition-colors"
              >
                Lookup
              </button>
            </form>

            <div className="flex items-center gap-2">
              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startBarcodeCamera}
                  className="px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-xs font-medium text-zinc-200 inline-flex items-center gap-2"
                >
                  <Camera className="w-4 h-4 text-emerald-400" />
                  Start Camera Scanner
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={snapBarcodeWithAi}
                    disabled={barcodeLoading}
                    className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Camera className="w-4 h-4" />
                    Capture Barcode Frame
                  </button>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-300"
                  >
                    Stop Camera
                  </button>
                </>
              )}
            </div>

            {cameraActive && (
              <div className="relative rounded-xl overflow-hidden border border-zinc-800 bg-black">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full max-h-56 object-cover"
                />
                <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-16 border-2 border-emerald-400/70 rounded-lg pointer-events-none" />
              </div>
            )}

            {barcodeError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-xl p-3">
                {barcodeError}
              </div>
            )}
          </section>

          <section className="lg:col-span-6 bg-[#121318] border border-zinc-800/80 rounded-2xl p-4">
            {barcodeLoading ? (
              <div className="h-full min-h-[200px] flex items-center justify-center gap-2 text-xs text-zinc-400">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-400" />
                Looking up product nutrition...
              </div>
            ) : !barcodeResult || !scaledBarcodePreview ? (
              <div className="h-full min-h-[200px] flex items-center justify-center text-center text-xs text-zinc-500 px-6">
                Scanned product nutrition facts and micronutrients will appear here.
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <div className="text-xs text-emerald-400 uppercase tracking-wide">
                    {barcodeResult.source === 'usda' ? 'USDA Branded' : 'OpenFoodFacts'}
                  </div>
                  <h4 className="text-lg font-semibold text-zinc-100">{barcodeResult.name}</h4>
                  <p className="text-xs text-zinc-400">
                    {barcodeResult.brand ? `${barcodeResult.brand} · ` : ''}
                    Base serving: {barcodeResult.servingSize}
                  </p>
                </div>

                {/* Barcode Portion Adjuster (g / oz / servings) */}
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-300 font-medium">Amount:</span>
                    <NumericDraftInput
                      value={
                        barcodeMode === 'servings'
                          ? round2(barcodeServings)
                          : barcodeMode === 'oz'
                            ? gramsToOz(barcodeGrams)
                            : Math.round(barcodeGrams)
                      }
                      onCommit={(val) => {
                        if (barcodeMode === 'servings') setBarcodeServings(val);
                        else setBarcodeGrams(barcodeMode === 'oz' ? ozToGrams(val) : val);
                      }}
                      onDraftChange={(val) => {
                        if (barcodeMode === 'servings') setBarcodeServings(val);
                        else setBarcodeGrams(barcodeMode === 'oz' ? ozToGrams(val) : val);
                      }}
                      min={barcodeMode === 'servings' ? 0.1 : barcodeMode === 'oz' ? 0.1 : 1}
                      max={barcodeMode === 'servings' ? 20 : barcodeMode === 'oz' ? 180 : 5000}
                      className="w-20 bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-right text-xs font-mono-num text-zinc-100"
                    />
                  </div>
                  <div className="flex items-center p-0.5 bg-zinc-950 border border-zinc-800 rounded-lg">
                    {(['g', 'oz', 'servings'] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setBarcodeMode(m)}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                          barcodeMode === m
                            ? 'bg-zinc-800 text-emerald-300'
                            : 'text-zinc-500 hover:text-zinc-200'
                        }`}
                      >
                        {m === 'servings' ? 'servings' : m}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-2">
                    <div className="text-[11px] text-zinc-400">Calories</div>
                    <div className="text-sm font-semibold font-mono-num text-zinc-100">
                      {scaledBarcodePreview.calories}
                    </div>
                  </div>
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-2">
                    <div className="text-[11px] text-zinc-400">Protein</div>
                    <div className="text-sm font-semibold font-mono-num text-zinc-100">
                      {scaledBarcodePreview.protein}g
                    </div>
                  </div>
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-2">
                    <div className="text-[11px] text-zinc-400">Carbs</div>
                    <div className="text-sm font-semibold font-mono-num text-zinc-100">
                      {scaledBarcodePreview.carbs}g
                    </div>
                  </div>
                  <div className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-2">
                    <div className="text-[11px] text-zinc-400">Fat</div>
                    <div className="text-sm font-semibold font-mono-num text-zinc-100">
                      {scaledBarcodePreview.fat}g
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => commitFood(scaledBarcodePreview, 1)}
                  className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-semibold transition-colors"
                >
                  Log {scaledBarcodePreview.servingSize} to {selectedMeal}
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

