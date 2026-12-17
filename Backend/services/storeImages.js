'use strict';

const crypto = require('crypto');
const { supabase } = require('../db');
const { imageType } = require('./productImages');

async function uploadStoreCover(file, storeId) {
  let type;
  try {
    type = imageType(file.buffer);
  } catch (error) {
    throw Object.assign(new Error('Usa una imagen JPEG, PNG o WebP.'), {
      statusCode: 400,
      publicMessage: 'Usa una imagen JPEG, PNG o WebP.',
    });
  }
  const bucket = process.env.PROFILE_IMAGES_BUCKET || process.env.PRODUCT_IMAGES_BUCKET || 'delicrunch-images';
  const extension = type === 'jpeg' ? 'jpg' : type;
  const key = `stores/${storeId}/cover/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage.from(bucket).upload(key, file.buffer, {
    contentType: `image/${type}`,
    upsert: false,
  });
  if (error) {
    throw Object.assign(new Error('No se pudo guardar la portada del comercio.'), {
      statusCode: 502,
      publicMessage: 'No se pudo guardar la portada. Intenta de nuevo.',
    });
  }
  return supabase.storage.from(bucket).getPublicUrl(key).data.publicUrl;
}

module.exports = { uploadStoreCover };
