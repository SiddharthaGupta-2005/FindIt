import { Readable } from 'node:stream';
import { v2 as cloudinary } from 'cloudinary';

export function createCloudinaryService(env) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
  });

  function uploadImageBuffer(buffer, { folder = 'findit/items' } = {}) {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        {
          folder,
          resource_type: 'image',
          transformation: [
            {
              width: 1200,
              crop: 'limit',
              quality: 'auto',
              fetch_format: 'auto',
            },
          ],
        },
        (error, result) => {
          if (error) {
            return reject(error);
          }
          return resolve({
            imageUrl: result.secure_url,
            imagePublicId: result.public_id,
          });
        }
      );

      Readable.from(buffer).pipe(uploadStream);
    });
  }

  async function deleteImage(publicId) {
    if (!publicId) {
      return null;
    }
    return cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
  }

  return {
    uploadImageBuffer,
    deleteImage,
  };
}
