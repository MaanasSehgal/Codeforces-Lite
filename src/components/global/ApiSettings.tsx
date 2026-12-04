import React, { useState, useEffect } from 'react';
import { Check, Edit2, Trash2, Key, ExternalLink, Server, RefreshCw, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useCFStore } from '../../zustand/useCFStore';
import { motion, AnimatePresence } from 'framer-motion';
import {
    checkLocalRunnerHealth,
    requestNativeMessagingPermission,
} from '../../utils/execution/executeLocal';
import { LocalHealthResponse } from '../../utils/execution/types';

const ApiSettings: React.FC = () => {
    const apiKey = useCFStore((state) => state.apiKey);
    const setApiKey = useCFStore((state) => state.setApiKey);
    const [isEditing, setIsEditing] = useState(false);
    const [tempKey, setTempKey] = useState('');

    // Backend state
    const [executionBackend, setExecutionBackend] = useState<'judge0' | 'local'>(
        (localStorage.getItem('executionBackend') as 'judge0' | 'local') || 'judge0'
    );
    const [localHealth, setLocalHealth] = useState<LocalHealthResponse | null>(null);
    const [isCheckingLocal, setIsCheckingLocal] = useState(false);

    // Ensure defaults
    useEffect(() => {
        localStorage.setItem('executionBackend', executionBackend);
        if (executionBackend === 'local') {
            void refreshLocalHealth();
        }
    }, [executionBackend]);

    const refreshLocalHealth = async () => {
        setIsCheckingLocal(true);
        const res = await checkLocalRunnerHealth();
        setLocalHealth(res);
        setIsCheckingLocal(false);
    };

    const handleGrantPermission = async () => {
        const granted = await requestNativeMessagingPermission();
        if (granted) {
            toast.success('Local runner permission granted');
        } else {
            toast.error('Permission was not granted');
        }
        await refreshLocalHealth();
    };

    const validateAndSaveKey = async () => {
        if (!tempKey.trim()) {
            return;
        }

        try {
            const response = await fetch('https://judge0-ce.p.rapidapi.com/languages', {
                headers: {
                    'x-rapidapi-host': 'judge0-ce.p.rapidapi.com',
                    'x-rapidapi-key': `${tempKey}`
                }
            });

            if (response.ok) {
                localStorage.setItem('judge0CEApiKey', tempKey);
                setApiKey(tempKey);
                setIsEditing(false);
                setTempKey('');
                toast.success('API key saved successfully');
            } else {
                toast.error('Invalid API key. Please check and try again');
            }
        } catch (error) {
            toast.error('Failed to validate API key. Please check your internet connection');
        }
    };

    const deleteKey = () => {
        localStorage.removeItem('judge0CEApiKey');
        setApiKey('');
        toast.success('API key removed');
    };

    return (
        <motion.div 
            className="w-full py-4 max-w-3xl mx-auto border-t-2 border-zinc-800"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
        >
            <div className='flex items-center justify-between mb-4'>
                <h2 className="text-xl font-semibold text-gray-800 dark:text-white">API Settings</h2>
                <a className='text-blue-500 hover:text-blue-600 flex items-center gap-1' href="https://github.com/MaanasSehgal/Codeforces-Lite?tab=readme-ov-file#how-to-get-api-key" target='_blank'>
                    How to get API key?
                    <ExternalLink size={10} />
                </a>
            </div>
            <motion.div 
                className="bg-white dark:bg-zinc-900 border dark:border-zinc-800 px-3 rounded-2xl"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.1, duration: 0.3 }}
            >
                {/* Backend Selector */}
                <div className="py-4 border-b dark:border-zinc-800">
                    <div className="flex items-center gap-2 mb-3">
                        <Server size={16} className="text-gray-500" />
                        <span className="font-medium text-gray-700 dark:text-gray-300">
                            Execution Backend
                        </span>
                    </div>
                    <div className="flex gap-2">
                        <motion.button
                            onClick={() => {
                                setExecutionBackend('judge0');
                                toast.success('Switched to Judge0');
                            }}
                            className={`px-4 py-2 rounded-lg text-sm transition ${
                                executionBackend === 'judge0'
                                    ? 'bg-blue-500 text-white'
                                    : 'bg-gray-100 dark:bg-zinc-700 dark:text-white'
                            }`}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                        >
                            Judge0
                        </motion.button>
                        <motion.button
                            onClick={() => {
                                setExecutionBackend('local');
                                toast.success('Switched to Local Runner');
                            }}
                            className={`px-4 py-2 rounded-lg text-sm transition ${
                                executionBackend === 'local'
                                    ? 'bg-blue-500 text-white'
                                    : 'bg-gray-100 dark:bg-zinc-700 dark:text-white'
                            }`}
                            whileHover={{ scale: 1.05 }}
                            whileTap={{ scale: 0.95 }}
                        >
                            Local Runner
                        </motion.button>
                    </div>
                </div>

                {/* Judge0 API Key Section */}
                <AnimatePresence>
                    {executionBackend === 'judge0' && (
                        <motion.div
                            className="py-4"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                        >
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Key size={16} className="text-gray-500" />
                                    <span className="font-medium text-gray-700 dark:text-gray-300">
                                        Judge0 API Key
                                    </span>
                                </div>
                                <div className="flex items-center gap-3">
                                    {apiKey && (
                                        <motion.button
                                            onClick={deleteKey}
                                            className="text-red-500 hover:text-red-600"
                                            whileHover={{ scale: 1.1 }}
                                            whileTap={{ scale: 0.95 }}
                                        >
                                            <Trash2 size={18} />
                                        </motion.button>
                                    )}
                                    <motion.button
                                        onClick={() => {
                                            setIsEditing(!isEditing);
                                            setTempKey(apiKey);
                                        }}
                                        className="text-blue-500 hover:text-blue-600"
                                        whileHover={{ scale: 1.1 }}
                                        whileTap={{ scale: 0.95 }}
                                    >
                                        <Edit2 size={18} />
                                    </motion.button>
                                </div>
                            </div>

                            <AnimatePresence>
                                {isEditing ? (
                                    <motion.div 
                                        className="mt-3"
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        transition={{ duration: 0.2 }}
                                    >
                                        <input
                                            type="password"
                                            placeholder="Enter your Judge0 API key"
                                            value={tempKey}
                                            onChange={(e) => setTempKey(e.target.value)}
                                            className="w-full p-2 mb-3 border bg-zinc-200 text-zinc-800 dark:bg-zinc-800 dark:border-zinc-700 dark:text-white"
                                        />
                                        <div className="flex gap-3">
                                            <motion.button
                                                onClick={() => {
                                                    setIsEditing(false);
                                                    setTempKey('');
                                                }}
                                                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 dark:bg-zinc-700 dark:hover:bg-zinc-600 dark:text-white"
                                                whileHover={{ scale: 1.05 }}
                                                whileTap={{ scale: 0.95 }}
                                            >
                                                Cancel
                                            </motion.button>
                                            <motion.button
                                                onClick={validateAndSaveKey}
                                                className="px-4 py-2 bg-blue-500 hover:bg-blue-600 text-white flex items-center gap-2"
                                                whileHover={{ scale: 1.05 }}
                                                whileTap={{ scale: 0.95 }}
                                            >
                                                <Check size={16} /> Save Key
                                            </motion.button>
                                        </div>
                                    </motion.div>
                                ) : (
                                    apiKey && (
                                        <motion.div 
                                            className="text-sm text-gray-500"
                                            initial={{ opacity: 0 }}
                                            animate={{ opacity: 1 }}
                                            transition={{ duration: 0.3 }}
                                        >
                                            API key is set and ready to use
                                        </motion.div>
                                    )
                                )}
                            </AnimatePresence>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Local Runner Settings */}
                <AnimatePresence>
                    {executionBackend === 'local' && (
                        <motion.div
                            className="py-4 space-y-3"
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                        >
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                    <Server size={16} className="text-gray-500" />
                                    <span className="font-medium text-gray-700 dark:text-gray-300">
                                        Background Local Runner
                                    </span>
                                </div>
                                <button
                                    onClick={refreshLocalHealth}
                                    disabled={isCheckingLocal}
                                    className="text-xs flex items-center gap-1 text-blue-500 hover:text-blue-600"
                                >
                                    <RefreshCw size={14} className={isCheckingLocal ? 'animate-spin' : ''} />
                                    {isCheckingLocal ? 'Checking...' : 'Refresh'}
                                </button>
                            </div>

                            {localHealth?.status === 'ok' ? (
                                <div className="p-3 rounded-lg bg-green-500/10 border border-green-500/30 text-xs text-green-600 dark:text-green-400 space-y-1">
                                    <div className="font-medium">Connected (runs automatically in background)</div>
                                    {localHealth.compilers && (
                                        <div className="text-gray-600 dark:text-gray-300">
                                            C++ (g++): {localHealth.compilers.cpp ? 'Ready' : 'Not found'} |{' '}
                                            C (gcc): {localHealth.compilers.c ? 'Ready' : 'Not found'} |{' '}
                                            Python: {localHealth.compilers.python ? 'Ready' : 'Not found'}
                                        </div>
                                    )}
                                </div>
                            ) : localHealth?.errorCode === 'PERMISSION_DENIED' ? (
                                <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-xs space-y-2">
                                    <p className="text-gray-700 dark:text-gray-300">
                                        Grant one-time permission so Codeforces-Lite can run code in the background.
                                    </p>
                                    <button
                                        onClick={handleGrantPermission}
                                        className="px-3 py-1.5 rounded-md bg-blue-500 hover:bg-blue-600 text-white flex items-center gap-1.5"
                                    >
                                        <ShieldCheck size={14} />
                                        Grant Permission
                                    </button>
                                </div>
                            ) : (
                                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                                    <p className="font-medium">One-time Local Runner setup required</p>
                                    <p>
                                        {localHealth?.errorMessage ||
                                            'Download and run the Local Runner executable once, then click Refresh.'}
                                    </p>
                                    <a
                                        href="https://github.com/MaanasSehgal/Codeforces-Lite/releases"
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-block text-blue-500 underline"
                                    >
                                        Download Local Runner (.exe / macOS / Linux)
                                    </a>
                                </div>
                            )}

                            {localHealth?.compilers && (!localHealth.compilers.cpp || !localHealth.compilers.python) && (
                                <div className="text-xs text-gray-500 dark:text-gray-400 space-y-1">
                                    {!localHealth.compilers.cpp && (
                                        <p>
                                            C++ compiler missing:{' '}
                                            <a
                                                href="https://code.visualstudio.com/docs/cpp/config-mingw"
                                                target="_blank"
                                                rel="noreferrer"
                                                className="text-blue-500 underline"
                                            >
                                                Install g++ / MinGW
                                            </a>
                                        </p>
                                    )}
                                    {!localHealth.compilers.python && (
                                        <p>
                                            Python runtime missing:{' '}
                                            <a
                                                href="https://www.python.org/downloads/"
                                                target="_blank"
                                                rel="noreferrer"
                                                className="text-blue-500 underline"
                                            >
                                                Install Python
                                            </a>
                                        </p>
                                    )}
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>
        </motion.div>
    );
};

export default ApiSettings;
