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
                className={`flex h-[72px] cursor-pointer items-center justify-center rounded-sm border border-dashed px-4 text-center ${isDragActive ? 'border-wb-accent bg-wb-select/40 text-white' : 'border-wb-edge text-wb-dim hover:border-wb-faint hover:text-white'}`}
            >
                <input {...getInputProps()} />
                {uploading ? 'Uploading…' : isDragActive ? 'Drop it here' : 'Drop a PDF or Word resume here, or click to choose one'}
            </div>
            {error && (
                <p className="mt-2 text-red-300">{error}</p>
            )}
        </div>
    );
}
