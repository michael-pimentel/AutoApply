'use client';

import { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { useRouter } from 'next/navigation';

export default function ResumeUploader() {
    const router = useRouter();
    const [uploading, setUploading] = useState(false);
    const [error, setError] = useState('');

    const onDrop = useCallback(async (acceptedFiles: File[]) => {
        const file = acceptedFiles[0];
        if (!file) return;

        setUploading(true);
        setError('');

        const formData = new FormData();
        formData.append('file', file);
        formData.append('isBase', 'true'); // Always set as base for now

        try {
            const res = await fetch('/api/resumes/upload', {
                method: 'POST',
                body: formData,
            });

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.error || 'Upload failed');
            }
            // Uploaded, but with no extractable text (e.g. a scanned PDF).
            if (data.warning) setError(data.warning);

            router.refresh();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setUploading(false);
        }
    }, [router]);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        accept: {
            'application/pdf': ['.pdf'],
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
        },
        maxFiles: 1,
    });

    return (
        <div className="w-full">
            <div
                {...getRootProps()}
                className={`border-2 border-dashed rounded-lg p-12 text-center cursor-pointer transition-colors
          ${isDragActive ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/10' : 'border-gray-300 dark:border-gray-700 hover:border-primary-500'}
        `}
            >
                <input {...getInputProps()} />
                {uploading ? (
                    <div>
                        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary-600 mx-auto mb-4"></div>
                        <p className="text-gray-500">Uploading...</p>
                    </div>
                ) : (
                    <div>
                        <div className="text-4xl mb-4">📄</div>
                        {isDragActive ? (
                            <p className="text-primary-600 font-medium">Drop the resume here...</p>
                        ) : (
                            <div>
                                <p className="text-lg font-medium text-gray-900 dark:text-gray-100">
                                    Upload your base resume
                                </p>
                                <p className="text-gray-500 text-sm mt-2">
                                    Drag & drop or click to select PDF/DOCX
                                </p>
                            </div>
                        )}
                    </div>
                )}
            </div>
            {error && (
                <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
            )}
        </div>
    );
}
