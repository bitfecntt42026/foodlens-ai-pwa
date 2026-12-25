'use strict';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
]);
const MAX_BASE64_LENGTH = 7 * 1024 * 1024;
const MODEL_PATTERN = /^gemini-[a-z0-9.-]{1,48}$/i;
const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const REQUEST_TIMEOUT_MS = 26000;

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
};

const DISH_PROMPT = [
  'Bạn là chuyên gia ẩm thực và dinh dưỡng Việt Nam. Hãy phân tích bức ảnh món ăn này và tra cứu Google Search để đảm bảo tên món, nguyên liệu và dinh dưỡng sát thực tế.',
  'Trả về DUY NHẤT một khối JSON hợp lệ (không thêm chữ ngoài JSON nếu có thể) theo cấu trúc sau:',
  '{',
  '  "dishName": "Tên món bằng tiếng Việt",',
  '  "englishName": "English name",',
  '  "origin": "Vùng miền / Quốc gia",',
  '  "confidence": "Cao / Trung bình / Thấp",',
  '  "description": "Mô tả ngắn 2-3 câu về món ăn",',
  '  "servingSize": "1 khẩu phần ước tính (ví dụ: 1 tô ~450 g)",',
  '  "calories": 450,',
  '  "proteinG": 28,',
  '  "carbsG": 52,',
  '  "fatG": 14,',
  '  "fiberG": 3,',
  '  "ingredients": [{ "name": "Tên nguyên liệu", "amount": "Định lượng ước tính" }],',
  '  "allergens": ["Dị ứng tiềm ẩn nếu có"]',
  '}',
  'Nếu ảnh không phải món ăn, vẫn trả JSON với dishName là "Không phát hiện món ăn" và mô tả rõ trong description.',
].join('\n');

function jsonResponse(statusCode, body) {
  return {
    statusCode,
    headers: BASE_HEADERS,
    body: JSON.stringify(body),
  };
}

function redactSecrets(message, apiKey) {
  let text = String(message || '');
  if (apiKey) {
    text = text.split(apiKey).join('[REDACTED]');
  }
  return text.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED]');
}

function parseJsonResult(rawText) {
  let cleaned = String(rawText || '').trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) cleaned = fenceMatch[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace <= firstBrace) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

exports.handler = async (event) => {
  const method = String(event?.httpMethod || '').toUpperCase();

  if (method === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        ...BASE_HEADERS,
        Allow: 'POST, OPTIONS',
      },
      body: '',
    };
  }

  if (method !== 'POST') {
    return jsonResponse(405, {
      error: 'Phương thức không được hỗ trợ. Chỉ chấp nhận POST.',
    });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return jsonResponse(503, {
      error: 'Máy chủ chưa cấu hình GEMINI_API_KEY.',
      code: 'MISSING_GEMINI_API_KEY',
    });
  }

  let bodyObj;
  try {
    const rawBody = event?.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : String(event?.body || '');
    bodyObj = JSON.parse(rawBody);
  } catch {
    return jsonResponse(400, {
      error: 'Dữ liệu JSON đầu vào không hợp lệ.',
    });
  }

  if (!bodyObj || typeof bodyObj !== 'object') {
    return jsonResponse(400, { error: 'Yêu cầu JSON không hợp lệ.' });
  }

  let base64 = typeof bodyObj.base64 === 'string' ? bodyObj.base64.trim() : '';
  const dataPrefix = base64.match(/^data:([^;,]+);base64,(.+)$/s);
  let inferredMime = '';
  if (dataPrefix) {
    inferredMime = dataPrefix[1].trim().toLowerCase();
    base64 = dataPrefix[2].trim();
  }

  if (!base64) {
    return jsonResponse(400, { error: 'Thiếu dữ liệu ảnh base64.' });
  }

  if (base64.length > MAX_BASE64_LENGTH) {
    return jsonResponse(413, {
      error: 'Ảnh quá lớn sau khi nén. Vui lòng chọn ảnh nhỏ hơn.',
    });
  }

  const requestedMime = typeof bodyObj.mimeType === 'string'
    ? bodyObj.mimeType.trim().toLowerCase()
    : inferredMime;
  const safeMimeType = ALLOWED_MIME_TYPES.has(requestedMime)
    ? requestedMime
    : 'image/jpeg';

  const requestedModel = typeof bodyObj.model === 'string' && bodyObj.model.trim()
    ? bodyObj.model.trim()
    : DEFAULT_MODEL;
  if (!MODEL_PATTERN.test(requestedModel)) {
    return jsonResponse(400, { error: 'Tên model Gemini không hợp lệ.' });
  }

  const enableGrounding = bodyObj.useGrounding !== false;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(requestedModel)}:generateContent`;

  const requestBody = {
    contents: [
      {
        parts: [
          { text: DISH_PROMPT },
          {
            inlineData: {
              mimeType: safeMimeType,
              data: base64,
            },
          },
        ],
      },
    ],
  };
  if (enableGrounding) {
    requestBody.tools = [{ google_search: {} }];
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = '';
      try {
        const errPayload = await response.json();
        detail = redactSecrets(errPayload?.error?.message || '', apiKey);
      } catch {
        detail = '';
      }

      if (response.status === 400) {
        return jsonResponse(400, {
          error: detail || 'Yêu cầu tới Gemini API không hợp lệ.',
        });
      }
      if (response.status === 429) {
        return jsonResponse(429, {
          error: 'Đã vượt giới hạn lượt gọi Gemini API (HTTP 429). Vui lòng đợi ít giây rồi thử lại.',
        });
      }
      if (response.status === 401 || response.status === 403) {
        return jsonResponse(502, {
          error: 'Khóa API trên máy chủ không hợp lệ hoặc bị giới hạn.',
        });
      }
      return jsonResponse(502, {
        error: detail
          ? `Lỗi máy chủ Gemini (HTTP ${response.status}): ${detail}`
          : `Lỗi máy chủ Gemini (HTTP ${response.status}).`,
      });
    }

    const payload = await response.json();
    const candidate = payload?.candidates?.[0];
    const text = (candidate?.content?.parts || [])
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('\n')
      .trim();

    if (!text) {
      return jsonResponse(502, {
        error: 'Gemini không trả về nội dung phân tích. Vui lòng thử ảnh rõ hơn.',
      });
    }

    return jsonResponse(200, {
      ok: true,
      model: requestedModel,
      text,
      result: parseJsonResult(text),
      groundingMetadata: candidate?.groundingMetadata || null,
    });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return jsonResponse(504, {
        error: 'Quá thời gian chờ phản hồi từ Gemini API. Vui lòng thử lại.',
      });
    }
    const safeErr = redactSecrets(err?.message || 'Lỗi kết nối Gemini API.', apiKey);
    return jsonResponse(502, {
      error: `Không thể kết nối máy chủ AI: ${safeErr}`,
    });
  } finally {
    clearTimeout(timer);
  }
};
