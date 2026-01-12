import { db } from '@/lib/db/db';
import { getSession } from '@/lib/auth/session';
import { AutopilotLog } from '@prisma/client';
import { formatDistanceToNow } from 'date-fns';

export default async function AutopilotPage() {
    const session = await getSession();

    if (!session) return null;

    const user = await db.user.findUnique({
        where: { id: session.userId },
    });

    if (!user) return null;

    const logs = await db.autopilotLog.findMany({
        where: { userId: session.userId },
        orderBy: { timestamp: 'desc' },
        take: 50,
    });

    return (
        <div className="max-w-4xl mx-auto space-y-8">
            <header className="flex justify-between items-center">
                <div>
                    <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">Autopilot</h1>
                    <p className="text-gray-500">Configure autonomous application settings.</p>
                </div>
                <div className={`px-4 py-2 rounded-full font-bold ${user.autopilotEnabled ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-700'}`}>
                    {user.autopilotEnabled ? 'ACTIVE' : 'INACTIVE'}
                </div>
            </header>

            {/* Configuration */}
            <div className="card">
                <h2 className="text-xl font-semibold mb-6 text-gray-900 dark:text-white">Settings</h2>
                <form action="/api/autopilot/config" method="POST" className="space-y-6">
                    <div className="flex items-center justify-between">
                        <label className="text-gray-700 dark:text-gray-300 font-medium">Enable Autopilot</label>
                        <div className="relative inline-block w-12 mr-2 align-middle select-none transition duration-200 ease-in">
                            <input
                                type="checkbox"
                                name="enabled"
                                id="toggle"
                                defaultChecked={user.autopilotEnabled}
                                className="toggle-checkbox absolute block w-6 h-6 rounded-full bg-white border-4 appearance-none cursor-pointer border-gray-300 checked:right-0 checked:border-green-400"
                            />
                            <label htmlFor="toggle" className="toggle-label block overflow-hidden h-6 rounded-full bg-gray-300 cursor-pointer checked:bg-green-400"></label>
                        </div>
                    </div>

                    <div>
                        <label className="label">Daily Submission Limit</label>
                        <div className="flex items-center gap-4">
                            <input
                                type="range"
                                name="limit"
                                min="1"
                                max="50"
                                defaultValue={user.dailySubmissionLimit}
                                className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                            />
                            <span className="font-mono text-lg w-8">{user.dailySubmissionLimit}</span>
                        </div>
                        <p className="text-sm text-gray-500 mt-1">Maximum number of applications to submit per day.</p>
                    </div>

                    <div>
                        <label className="label">Fit Score Threshold ({user.fitScoreThreshold}%)</label>
                        <input
                            type="range"
                            name="threshold"
                            min="50"
                            max="95"
                            defaultValue={user.fitScoreThreshold}
                            className="w-full h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer"
                        />
                        <p className="text-sm text-gray-500 mt-1">Minimum match score required to auto-apply.</p>
                    </div>

                    <button type="submit" className="btn-primary w-full sm:w-auto">
                        Save Settings
                    </button>
                </form>
            </div>

            {/* Logs */}
            <div className="card">
                <h2 className="text-xl font-semibold mb-6 text-gray-900 dark:text-white">Activity Log</h2>
                <div className="space-y-4 max-h-96 overflow-y-auto pr-2">
                    {logs.length === 0 ? (
                        <p className="text-gray-500 italic">No activity logs yet.</p>
                    ) : (
                        logs.map((log: AutopilotLog) => (
                            <div key={log.id} className="flex gap-4 p-3 border-b border-gray-100 dark:border-gray-800 last:border-0">
                                <div className={`mt-1 h-2 w-2 rounded-full flex-shrink-0 ${log.status === 'SUCCESS' ? 'bg-green-500' :
                                    log.status === 'FAILED' ? 'bg-red-500' : 'bg-blue-500'
                                    }`} />
                                <div className="flex-1">
                                    <div className="flex justify-between">
                                        <span className="font-medium text-gray-900 dark:text-white">{log.action}</span>
                                        <span className="text-xs text-gray-500">
                                            {formatDistanceToNow(new Date(log.timestamp), { addSuffix: true })}
                                        </span>
                                    </div>
                                    {log.metadata && (
                                        <p className="text-sm text-gray-600 dark:text-gray-400 mt-1 line-clamp-2">
                                            {log.metadata}
                                        </p>
                                    )}
                                    {log.errorMessage && (
                                        <p className="text-sm text-red-600 dark:text-red-400 mt-1">
                                            Error: {log.errorMessage}
                                        </p>
                                    )}
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </div>

            {/* CSS for simple toggle switch */}
            <style>{`
        .toggle-checkbox:checked {
          right: 0;
          border-color: #68D391;
        }
        .toggle-checkbox:checked + .toggle-label {
          background-color: #68D391;
        }
      `}</style>
        </div>
    );
}
