import {useEffect, useState} from 'react';
import {Card, CardContent, CardHeader, CardTitle} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Alert, AlertDescription} from './components/ui/alert';
import {Button} from './components/ui/button';
import {CartesianGrid, Legend, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {ArrowUpDown, Loader2, Plus, Trash2} from 'lucide-react';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue,} from "@/components/ui/select";
import {Progress} from "@/components/ui/progress";
import {netWei, weiToEth, isValidEthAddress} from './lib/eth';
import {closestPastPrice, type PriceMaps} from './lib/prices';
import {fetchAddressTxs, fetchPriceMaps} from './lib/fetchers';

interface Transaction {
    txid: string;
    timestamp: Date;
    amount: number; // netto ETH (float), incl. gasfees
    valueEur: number;
    valueUsd: number;
    currentValueEur: number;
    currentValueUsd: number;
}

interface ChartDataPoint {
    timestamp: number;
    valueEur: number;
    valueUsd: number;
    depositValueEur: number;
    depositValueUsd: number;
    historicalValueEur: number;
    historicalValueUsd: number;
    cumulativeSats: number;
    cumulativeValueEur: number;
    cumulativeValueUsd: number;
    cumulativeDepositValueEur: number;
    cumulativeDepositValueUsd: number;
    cumulativeHistoricalValueEur: number;
    cumulativeHistoricalValueUsd: number;
}

interface YearlyStats {
    year: number;
    totalValue: number;
    totalValueUsd: number;
    deposits: number;
    depositsUsd: number;
    profitEur: string;
    profitUsd: string;
}

interface DailyDataPoint {
    timestamp: string;
    valueEur: number;
    valueUsd: number;
    depositValueEur: number;
    depositValueUsd: number;
    historicalValueEur: number;
    historicalValueUsd: number;
    cumulativeValueEur: number;
    cumulativeValueUsd: number;
    cumulativeDepositValueEur: number;
    cumulativeDepositValueUsd: number;
    cumulativeHistoricalValueEur: number;
    cumulativeHistoricalValueUsd: number;
    cumulativeSats: number;
}

const formatEth = (v: number) =>
    v.toLocaleString(undefined, {maximumFractionDigits: 6});

const CurrencyToggle = ({ value, onChange }) => {
    return (
        <div className="flex justify-center my-6">
            <div className="relative bg-gray-100 p-1 rounded-lg inline-flex">
                <div
                    className={`
            absolute h-8 top-1 transition-all duration-200 ease-out rounded-md bg-white shadow-sm
            ${value === 'EUR' ? 'left-1 w-[90px]' : ''}
            ${value === 'BOTH' ? 'left-[92px] w-[90px]' : ''}
            ${value === 'USD' ? 'left-[183px] w-[90px]' : ''}
          `}
                />
                <button
                    onClick={() => onChange('EUR')}
                    className={`
            relative w-[90px] py-1.5 rounded-md text-sm font-medium transition-colors duration-200
            ${value === 'EUR' ? 'text-gray-900' : 'text-gray-600 hover:text-gray-900'}
          `}
                >
          <span className="flex items-center justify-center gap-1">
            <span>€</span>
            <span>EUR</span>
          </span>
                </button>
                <button
                    onClick={() => onChange('BOTH')}
                    className={`
            relative w-[90px] py-1.5 rounded-md text-sm font-medium transition-colors duration-200
            ${value === 'BOTH' ? 'text-gray-900' : 'text-gray-600 hover:text-gray-900'}
          `}
                >
          <span className="flex items-center justify-center gap-1">
            <span>€/$</span>
            <span>Both</span>
          </span>
                </button>
                <button
                    onClick={() => onChange('USD')}
                    className={`
            relative w-[90px] py-1.5 rounded-md text-sm font-medium transition-colors duration-200
            ${value === 'USD' ? 'text-gray-900' : 'text-gray-600 hover:text-gray-900'}
          `}
                >
          <span className="flex items-center justify-center gap-1">
            <span>$</span>
            <span>USD</span>
          </span>
                </button>
            </div>
        </div>
    );
};

const CryptoTracker = () => {
    const [addresses, setAddresses] = useState<string[]>(() => {
        const param = new URL(window.location.toString()).searchParams.get('addresses');
        return param ? param.split(',').filter(addr => addr.trim()) : [];
    });
    const [newAddress, setNewAddress] = useState('');
    const [transactions, setTransactions] = useState<Transaction[]>([]);
    const [chartData, setChartData] = useState<ChartDataPoint[]>([]);
    const [yearlyData, setYearlyData] = useState<YearlyStats[]>([]);
    const [, setPriceData] = useState<PriceMaps | {}>({});
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [sortConfig, setSortConfig] = useState({key: 'timestamp', direction: 'desc'});
    const [filterYear, setFilterYear] = useState('all');
    const [loadingProgress, setLoadingProgress] = useState(0);
    const [loadingStatus, setLoadingStatus] = useState('');
    const [currencyPreference, setCurrencyPreference] = useState(() => {
        const locale = navigator.language.toUpperCase();
        const eurCountries = [
            'DE', 'FR', 'IT', 'ES', 'NL', 'BE', 'AT', 'IE', 'FI', 'GR',
            'PT', 'LU', 'SK', 'SI', 'EE', 'LV', 'LT', 'CY', 'MT',
            'HR', 'AD', 'MC', 'SM', 'VA',
            'ME', 'XK',
            'GP', 'MQ', 'GF', 'RE', 'YT', 'PM', 'BL', 'MF',
            'AW', 'CW', 'SX', 'BQ'
        ];
        return eurCountries.some(country => locale.includes(country)) ? 'EUR' : 'USD';
    });
    const [visibleLines, setVisibleLines] = useState({
        portfolioEUR: currencyPreference !== 'USD',
        portfolioUSD: currencyPreference !== 'EUR',
        depositEUR: currencyPreference !== 'USD',
        depositUSD: currencyPreference !== 'EUR',
        sats: false
    });

    const calculateTickInterval = () => {
        if (!chartData.length) return 50;

        const visibleData = chartData.filter(point => {
            if (!zoomDomain) return true;
            return point.timestamp >= zoomDomain[0] && point.timestamp <= zoomDomain[1];
        });

        const containerWidth = 800;
        const dateWidth = 100;
        const maxTicks = Math.floor(containerWidth / dateWidth);

        return Math.ceil(visibleData.length / maxTicks);
    };

    const generateTicks = () => {
        if (!chartData.length) return [];

        const visibleData = chartData.filter(point => {
            if (!zoomDomain) return true;
            return point.timestamp >= zoomDomain[0] && point.timestamp <= zoomDomain[1];
        }).map(point => point.timestamp);

        if (visibleData.length <= 1) return visibleData;

        const interval = calculateTickInterval();
        const ticks = [];

        for (let i = 0; i < visibleData.length; i += interval) {
            ticks.push(visibleData[i]);
        }

        if (ticks[ticks.length - 1] !== visibleData[visibleData.length - 1]) {
            ticks.push(visibleData[visibleData.length - 1]);
        }

        return ticks;
    };

    const [startDomain, setStartDomain] = useState(null);
    const [endDomain, setEndDomain] = useState(null);
    const [zoomDomain, setZoomDomain] = useState(null);

    const handleLegendClick = (entry) => {
        const lineKey = {
            "Portfolio Value (EUR)": "portfolioEUR",
            "Portfolio Value (USD)": "portfolioUSD",
            "Deposit Value (EUR)": "depositEUR",
            "Deposit Value (USD)": "depositUSD",
            "Cumulative ETH": "sats"
        }[entry.value];

        if (lineKey) {
            setVisibleLines(prev => {
                const visibleCount = Object.values(prev).filter(Boolean).length;
                if (visibleCount === 1 && prev[lineKey]) {
                    return prev;
                }
                return {
                    ...prev,
                    [lineKey]: !prev[lineKey]
                };
            });
        }
    };
    useEffect(() => {
        setVisibleLines(prev => ({
            ...prev,
            portfolioEUR: currencyPreference !== 'USD',
            portfolioUSD: currencyPreference !== 'EUR',
            depositEUR: currencyPreference !== 'USD',
            depositUSD: currencyPreference !== 'EUR'
        }));
    }, [currencyPreference]);

    // URL parameter handling
    const updateUrlParams = (addrs) => {
        const url = new URL(window.location.toString());
        if (addrs.length > 0) {
            url.searchParams.set('addresses', addrs.join(','));
        } else {
            url.searchParams.delete('addresses');
        }
        window.history.pushState({}, '', url);
    };

    // Update URL when addresses change
    useEffect(() => {
        updateUrlParams(addresses);
    }, [addresses]);

    const handleAddAddress = () => {
        const addr = newAddress.trim();
        if (!isValidEthAddress(addr)) {
            setError('Voer een geldig Ethereum-adres in (0x… , 42 tekens)');
            return;
        }

        if (addresses.some(a => a.toLowerCase() === addr.toLowerCase())) {
            setError('Adres is al toegevoegd');
            return;
        }

        setAddresses([...addresses, addr]);
        setNewAddress('');
        setError('');
    };

    const handleRemoveAddress = (address) => {
        setAddresses(addresses.filter(a => a !== address));
    };

    // Handle browser back/forward
    useEffect(() => {
        const handlePopState = () => {
            const url = new URL(window.location.toString());

            const addressParam = url.searchParams.get('addresses');
            if (addressParam) {
                setAddresses(addressParam.split(',').filter(addr => addr.trim()));
            } else {
                setAddresses([]);
            }
        };

        window.addEventListener('popstate', handlePopState);
        return () => window.removeEventListener('popstate', handlePopState);
    }, []);

    // Share button handler
    const handleShare = () => {
        if (navigator.share) {
            navigator.share({
                title: 'Ethereum Holdings Tracker',
                url: window.location.href
            }).catch(console.error);
        } else {
            navigator.clipboard.writeText(window.location.href)
                .then(() => alert('URL copied to clipboard!'))
                .catch(console.error);
        }
    };

    const processTransactions = async () => {
        setLoading(true);
        setError('');
        try {
            setLoadingProgress(0);
            const perAddr = await Promise.all(
                addresses.map(address =>
                    fetchAddressTxs(address, setLoadingStatus, setLoadingProgress).then(raw =>
                        raw
                            .map(tx => ({
                                txid: tx.hash,
                                timestamp: new Date(Number(tx.timeStamp) * 1000),
                                amount: weiToEth(netWei(tx, address, true)), // ETH float, incl. gas
                            }))
                            .filter(t => !isNaN(t.timestamp.getTime()) && t.amount !== 0)
                    )
                )
            );
            const flatTxs = perAddr.flat();

            if (flatTxs.length === 0) {
                setTransactions([]);
                setChartData([]);
                setYearlyData([]);
                return;
            }

            setLoadingStatus('Prijshistorie ophalen...');
            const earliest = Math.min(...flatTxs.map(t => Math.floor(t.timestamp.getTime() / 1000)));
            const prices = await fetchPriceMaps(earliest);
            const usdTimestamps = Object.keys(prices.USD).map(Number);
            const latestTimestamp = Math.max(...usdTimestamps);

            const processedTxs: Transaction[] = flatTxs.map(tx => {
                const txTimestampSeconds = Math.floor(tx.timestamp.getTime() / 1000);
                return {
                    ...tx,
                    valueEur: tx.amount * closestPastPrice(prices.EUR, txTimestampSeconds),
                    valueUsd: tx.amount * closestPastPrice(prices.USD, txTimestampSeconds),
                    currentValueEur: tx.amount * (prices.EUR[latestTimestamp] ?? 0),
                    currentValueUsd: tx.amount * (prices.USD[latestTimestamp] ?? 0),
                };
            });
            setTransactions(processedTxs);
            setPriceData(prices);
            updateChartData(processedTxs, prices);
            updateYearlyData(processedTxs);
        } catch (error) {
            console.error('Processing error:', error);
            setError(error.message);
        } finally {
            setLoading(false);
        }
    };

    const updateChartData = (txs: Transaction[], prices: PriceMaps): void => {
        const dailyData: { [date: string]: DailyDataPoint } = {};
        let cumulativeEth = 0;
        let cumulativeDepositEur = 0;
        let cumulativeDepositUsd = 0;

        const sortedTxs = [...txs].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

        const timestamps = Object.keys(prices.EUR).map(Number);
        const usdTimestamps = Object.keys(prices.USD).map(Number);
        const latestEurTimestamp = timestamps.length ? Math.max(...timestamps) : 0;
        const latestUsdTimestamp = usdTimestamps.length ? Math.max(...usdTimestamps) : 0;
        const currentEurPrice = prices.EUR[latestEurTimestamp] ?? 0;
        const currentUsdPrice = prices.USD[latestUsdTimestamp] ?? 0;

        sortedTxs.forEach(tx => {
            const date = tx.timestamp.toISOString().split('T')[0];
            const txTimestampSeconds = Math.floor(tx.timestamp.getTime() / 1000);

            cumulativeEth += tx.amount;
            cumulativeDepositEur += tx.valueEur;
            cumulativeDepositUsd += tx.valueUsd;

            if (!dailyData[date]) {
                dailyData[date] = {
                    timestamp: date,
                    valueEur: 0,
                    valueUsd: 0,
                    depositValueEur: 0,
                    depositValueUsd: 0,
                    historicalValueEur: 0,
                    historicalValueUsd: 0,
                    cumulativeValueEur: 0,
                    cumulativeValueUsd: 0,
                    cumulativeDepositValueEur: cumulativeDepositEur,
                    cumulativeDepositValueUsd: cumulativeDepositUsd,
                    cumulativeHistoricalValueEur: 0,
                    cumulativeHistoricalValueUsd: 0,
                    cumulativeSats: cumulativeEth,
                };
            }

            const historicalEurPrice = closestPastPrice(prices.EUR, txTimestampSeconds);
            const historicalUsdPrice = closestPastPrice(prices.USD, txTimestampSeconds);

            dailyData[date].valueEur += tx.valueEur;
            dailyData[date].valueUsd += tx.valueUsd;
            dailyData[date].depositValueEur = tx.valueEur;
            dailyData[date].depositValueUsd = tx.valueUsd;
            dailyData[date].historicalValueEur = cumulativeEth * historicalEurPrice;
            dailyData[date].historicalValueUsd = cumulativeEth * historicalUsdPrice;
            dailyData[date].cumulativeDepositValueEur = cumulativeDepositEur;
            dailyData[date].cumulativeDepositValueUsd = cumulativeDepositUsd;
            dailyData[date].cumulativeSats = cumulativeEth;
        });

        const chartData = Object.values(dailyData)
            .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
            .map(day => ({
                ...day,
                timestamp: new Date(day.timestamp).getTime(),
                cumulativeHistoricalValueEur: day.historicalValueEur,
                cumulativeHistoricalValueUsd: day.historicalValueUsd
            }));

        if (chartData.length > 0) {
            const lastEntry = chartData[chartData.length - 1];
            const today = new Date().getTime();

            if (today !== lastEntry.timestamp) {
                chartData.push({
                    ...lastEntry,
                    timestamp: today,
                    valueEur: 0,
                    valueUsd: 0,
                    depositValueEur: 0,
                    depositValueUsd: 0,
                    historicalValueEur: lastEntry.cumulativeSats * currentEurPrice,
                    historicalValueUsd: lastEntry.cumulativeSats * currentUsdPrice,
                    cumulativeHistoricalValueEur: lastEntry.cumulativeSats * currentEurPrice,
                    cumulativeHistoricalValueUsd: lastEntry.cumulativeSats * currentUsdPrice,
                });
            }
        }

        setChartData(chartData);
    };

    const updateYearlyData = (txs: Transaction[]) => {
        const yearlyStats: {
            [key: number]: {
                year: number;
                totalValue: number;
                totalValueUsd: number;
                deposits: number;
                depositsUsd: number;
            }
        } = {};

        txs.forEach(tx => {
            const year = tx.timestamp.getFullYear();

            if (!yearlyStats[year]) {
                yearlyStats[year] = {
                    year,
                    totalValue: 0,
                    totalValueUsd: 0,
                    deposits: 0,
                    depositsUsd: 0
                };
            }

            yearlyStats[year].totalValue += tx.currentValueEur;
            yearlyStats[year].totalValueUsd += tx.currentValueUsd;

            yearlyStats[year].deposits += tx.valueEur;
            yearlyStats[year].depositsUsd += tx.valueUsd;
        });

        const yearlyData: YearlyStats[] = Object.values(yearlyStats)
            .map(stat => ({
                ...stat,
                profitEur: stat.deposits > 0
                    ? ((stat.totalValue - stat.deposits) / stat.deposits * 100).toFixed(2)
                    : '0.00',
                profitUsd: stat.depositsUsd > 0
                    ? ((stat.totalValueUsd - stat.depositsUsd) / stat.depositsUsd * 100).toFixed(2)
                    : '0.00'
            }))
            .sort((a, b) => b.year - a.year);

        setYearlyData(yearlyData);
    };

    // Sort handler for tables
    const handleSort = (key) => {
        setSortConfig({
            key,
            direction: sortConfig.key === key && sortConfig.direction === 'asc' ? 'desc' : 'asc',
        });
    };

    // Effect to process transactions when addresses change
    useEffect(() => {
        if (addresses.length > 0) {
            processTransactions();
        }
    }, [addresses]);

    // Sort and filter transactions for display
    const getSortedTransactions = () => {
        const filtered = filterYear === 'all'
            ? transactions
            : transactions.filter(tx => tx.timestamp.getFullYear().toString() === filterYear);

        return filtered.sort((a, b) => {
            const aValue = a[sortConfig.key];
            const bValue = b[sortConfig.key];
            if (sortConfig.direction === 'asc') {
                return aValue > bValue ? 1 : -1;
            }
            return aValue < bValue ? 1 : -1;
        });
    };
    const getVisibleData = () => {
        if (!chartData.length) return { valueMin: 0, valueMax: 0, satsMin: 0, satsMax: 0 };

        const visibleData = chartData.filter(point => {
            if (!zoomDomain) return true;
            return point.timestamp >= zoomDomain[0] && point.timestamp <= zoomDomain[1];
        });

        const values = visibleData.flatMap(point => {
            const points = [];
            if (visibleLines.portfolioEUR) points.push(point.cumulativeHistoricalValueEur);
            if (visibleLines.portfolioUSD) points.push(point.cumulativeHistoricalValueUsd);
            if (visibleLines.depositEUR) points.push(point.cumulativeDepositValueEur);
            if (visibleLines.depositUSD) points.push(point.cumulativeDepositValueUsd);
            return points;
        });

        const satsValues = visibleData.flatMap(point =>
            visibleLines.sats ? [point.cumulativeSats] : []
        );

        return {
            valueMin: values.length ? Math.min(...values) : 0,
            valueMax: values.length ? Math.max(...values) : 0,
            satsMin: satsValues.length ? Math.min(...satsValues) : 0,
            satsMax: satsValues.length ? Math.max(...satsValues) : 0
        };
    };

    const handleChartMouseDown = (e) => {
        if (e && e.activeLabel) {
            try {
                const timestamp = new Date(e.activeLabel).getTime();
                if (!isNaN(timestamp)) {
                    setStartDomain(e.activeLabel);
                }
            } catch (error) {
                console.error('Invalid timestamp:', e.activeLabel);
            }
        }
    };

    const handleChartMouseMove = (e) => {
        if (startDomain && e && e.activeLabel) {
            try {
                const timestamp = new Date(e.activeLabel).getTime();
                if (!isNaN(timestamp) && e.activeLabel !== endDomain) {
                    setEndDomain(e.activeLabel);
                }
            } catch (error) {
                console.error('Invalid timestamp:', e.activeLabel);
            }
        }
    };
    const handleChartMouseUp = () => {
        if (startDomain && endDomain) {
            try {
                const start = new Date(startDomain).getTime();
                const end = new Date(endDomain).getTime();
                if (!isNaN(start) && !isNaN(end)) {
                    const timestamps = [...new Set(chartData.map(point => point.timestamp))].sort((a, b) => a - b);

                    if (timestamps.length > 1) {
                        const newStart = Math.min(start, end);
                        const newEnd = Math.max(start, end);

                        const pointsInRange = timestamps.filter(t => t >= newStart && t <= newEnd);

                        if (pointsInRange.length < 2) {
                            const closestIndex = timestamps.findIndex(t => t >= newStart);

                            if (closestIndex === timestamps.length - 1) {
                                const rangeStart = timestamps[timestamps.length - 2];
                                const rangeEnd = timestamps[timestamps.length - 1];
                                setZoomDomain([rangeStart, rangeEnd]);
                            } else {
                                const rangeStart = timestamps[Math.max(0, closestIndex)];
                                const rangeEnd = timestamps[Math.min(timestamps.length - 1, closestIndex + 1)];
                                setZoomDomain([rangeStart, rangeEnd]);
                            }
                        } else {
                            setZoomDomain([newStart, newEnd]);
                        }
                    }
                }
            } catch (error) {
                console.error('Invalid domain:', { startDomain, endDomain });
            }
        }
        setStartDomain(null);
        setEndDomain(null);
    };
    const visibleRange = getVisibleData();
    const shouldShowDots = () => {
        if (!chartData.length || !zoomDomain) return false;
        const timeRange = zoomDomain[1] - zoomDomain[0];
        const dayRange = timeRange / (24 * 60 * 60 * 1000);
        return dayRange <= 1;
    };
    return (
        <div className="max-w-6xl mx-auto p-4 space-y-6">
            <Card>
                <CardHeader>
                    <div className="flex justify-between items-center">
                        <CardTitle>Ethereum Holdings Tracker</CardTitle>
                        <p className="text-sm text-muted-foreground">
                            Track your Ethereum journey by adding your addresses. See how your holdings have grown over time,
                            analyze your historical returns, and view your complete transaction history. The chart shows your
                            total portfolio value at each point in time (blue), your cumulative deposits (gray), and your
                            total amount of ETH (green).
                        </p>
                        {addresses.length > 0 && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleShare}
                            >
                                Share
                            </Button>
                        )}
                    </div>
                </CardHeader>
                <CardContent>
                    <div className="space-y-4">
                        {/* Address Input Section */}
                        <div className="flex gap-2">
                            <Input
                                type="text"
                                value={newAddress}
                                onChange={(e) => setNewAddress(e.target.value)}
                                placeholder="Enter Ethereum address (0x…)"
                                className="flex-1"
                                onKeyPress={(e) => {
                                    if (e.key === 'Enter') {
                                        handleAddAddress();
                                    }
                                }}
                            />
                            <Button onClick={handleAddAddress} disabled={loading}>
                                <Plus className="w-4 h-4 mr-2"/>
                                Add Address
                            </Button>
                        </div>

                        {/* Address List */}
                        <div className="space-y-2">
                            {addresses.map((address) => (
                                <div
                                    key={address}
                                    className="flex items-center justify-between p-2 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
                                >
                                    <span className="font-mono text-sm break-all">{address}</span>
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => handleRemoveAddress(address)}
                                        disabled={loading}
                                        className="ml-2 text-gray-500 hover:text-red-500"
                                    >
                                        <Trash2 className="w-4 h-4"/>
                                    </Button>
                                </div>
                            ))}
                        </div>
                        {loading && (
                            <div className="space-y-2 my-4">
                                <div className="flex items-center gap-2">
                                    <Loader2 className="h-4 w-4 animate-spin"/>
                                    <span className="text-sm text-gray-500">{loadingStatus}</span>
                                </div>
                                <Progress value={loadingProgress}/>
                            </div>
                        )}

                        {/* Error Display */}
                        {error && (
                            <Alert variant="destructive" className="my-4">
                                <AlertDescription>{error}</AlertDescription>
                            </Alert>
                        )}
                        {/* Summary Statistics */}
                        <CurrencyToggle
                            value={currencyPreference}
                            onChange={setCurrencyPreference}
                        />
                        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
                            <Card>
                                <CardContent className="pt-6">
                                    <div className="text-2xl font-bold text-center">
                                        {transactions.length.toLocaleString()}
                                    </div>
                                    <div className="text-sm text-gray-500 text-center">Total Transactions</div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardContent className="pt-6">
                                    <div className="text-xl font-bold text-center break-all">
                                        {formatEth(transactions.reduce((sum, tx) => sum + tx.amount, 0))}
                                        <span className="text-base ml-1">ETH</span>
                                    </div>
                                    <div className="text-sm text-gray-500 text-center">Total ETH</div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardContent className="pt-6">
                                    <div className="text-xl font-bold text-center break-all">
                                        {currencyPreference !== 'USD' && (
                                            <>€{(transactions.reduce((sum, tx) => sum + tx.valueEur, 0))
                                                .toLocaleString(undefined, {maximumFractionDigits: 0})}</>
                                        )}
                                        {currencyPreference === 'BOTH' && <br />}
                                        {currencyPreference !== 'EUR' && (
                                            <>${(transactions.reduce((sum, tx) => sum + tx.valueUsd, 0))
                                                .toLocaleString(undefined, {maximumFractionDigits: 0})}</>
                                        )}
                                    </div>
                                    <div className="text-sm text-gray-500 text-center">Cumulative Deposit Value</div>
                                </CardContent>
                            </Card>

                            <Card>
                                <CardContent className="pt-6">
                                    <div className="text-xl font-bold text-center break-all">
                                        {currencyPreference !== 'USD' && (
                                            <>€{(transactions.reduce((sum, tx) => sum + tx.currentValueEur, 0))
                                                .toLocaleString(undefined, {maximumFractionDigits: 0})}</>
                                        )}
                                        {currencyPreference === 'BOTH' && <br />}
                                        {currencyPreference !== 'EUR' && (
                                            <>${(transactions.reduce((sum, tx) => sum + tx.currentValueUsd, 0))
                                                .toLocaleString(undefined, {maximumFractionDigits: 0})}</>
                                        )}
                                    </div>
                                    <div className="text-sm text-gray-500 text-center">Cumulative Current Value</div>
                                </CardContent>
                            </Card>
                            <Card>
                                <CardContent className="pt-6">
                                    <div className="text-2xl font-bold text-center">
                                        {currencyPreference !== 'USD' && (
                                            <>{((transactions.reduce((sum, tx) => sum + tx.currentValueEur, 0) /
                                                transactions.reduce((sum, tx) => sum + tx.valueEur, 0) - 1) * 100).toFixed(2)}%</>
                                        )}
                                        {currencyPreference === 'BOTH' && <br />}
                                        {currencyPreference !== 'EUR' && (
                                            <>{((transactions.reduce((sum, tx) => sum + tx.currentValueUsd, 0) /
                                                transactions.reduce((sum, tx) => sum + tx.valueUsd, 0) - 1) * 100).toFixed(2)}%</>
                                        )}
                                    </div>
                                    <div className="text-sm text-gray-500 text-center">
                                        Total Return {currencyPreference === 'BOTH' ? '(EUR/USD)' :
                                        currencyPreference === 'EUR' ? '(EUR)' : '(USD)'}
                                    </div>
                                </CardContent>
                            </Card>
                        </div>
                        {/* Chart */}
                        <Card>
                            <CardHeader>
                                <CardTitle>Value Over Time</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="h-[400px]">
                                    <ResponsiveContainer width="100%" height="100%">
                                        <LineChart
                                            data={chartData}
                                            onMouseDown={handleChartMouseDown}
                                            onMouseMove={handleChartMouseMove}
                                            onMouseUp={handleChartMouseUp}
                                            margin={{right: 40 }}
                                        >
                                            <CartesianGrid strokeDasharray="3 3"/>
                                            <XAxis
                                                dataKey="timestamp"
                                                domain={zoomDomain || ['dataMin', 'dataMax']}
                                                type="number"
                                                scale="time"
                                                tickFormatter={(timestamp) => new Date(timestamp).toLocaleDateString()}
                                                allowDataOverflow={true}
                                                ticks={generateTicks()}
                                                interval={0}
                                            />
                                            <YAxis
                                                yAxisId="left"
                                                label={{value: 'EUR / USD', angle: -90, position: 'insideLeft'}}
                                                domain={[
                                                    visibleRange.valueMin * 0.9995,
                                                    visibleRange.valueMax * 1.0005
                                                ]}
                                                allowDataOverflow={true}
                                                scale="linear"
                                                hide={!visibleLines.portfolioEUR && !visibleLines.portfolioUSD && !visibleLines.depositEUR && !visibleLines.depositUSD}

                                                tickFormatter={(value) => {
                                                    if (value >= 1000000) {
                                                        return `${(value / 1000000).toFixed(1)}M`;
                                                    } else if (value >= 1000) {
                                                        return `${(value / 1000).toFixed(1)}k`;
                                                    }
                                                    return value.toFixed(0);
                                                }}
                                            />
                                            <YAxis
                                                yAxisId="right"
                                                orientation="right"
                                                label={{value: 'ETH', angle: 90, position: 'insideRight'}}
                                                domain={[
                                                    visibleRange.satsMin * 0.9995,
                                                    visibleRange.satsMax * 1.0005
                                                ]}
                                                allowDataOverflow={true}
                                                scale="linear"
                                                hide={!visibleLines.sats}
                                                tickFormatter={(value) => {
                                                    if (value >= 1000) {
                                                        return `${(value / 1000).toFixed(1)}k`;
                                                    }
                                                    return value.toLocaleString(undefined, {maximumFractionDigits: 4});
                                                }}
                                            />
                                            <Tooltip
                                                formatter={(value: number, name: string) => {
                                                    if (name === "Cumulative ETH") {
                                                        return `${formatEth(value)} ETH`;
                                                    }
                                                    return `${String(name).includes('USD') ? '$' : '€'}${value.toLocaleString(undefined, {maximumFractionDigits: 2})}`;
                                                }}
                                                labelFormatter={(label) => new Date(label).toLocaleDateString()}
                                            />
                                            <Legend
                                                onClick={handleLegendClick}
                                                formatter={(value, entry) => {
                                                    const opacity = visibleLines[{
                                                        "Portfolio Value (EUR)": "portfolioEUR",
                                                        "Portfolio Value (USD)": "portfolioUSD",
                                                        "Deposit Value (EUR)": "depositEUR",
                                                        "Deposit Value (USD)": "depositUSD",
                                                        "Cumulative ETH": "sats"
                                                    }[value]] ? 1 : 0.3;

                                                    return <span style={{color: entry.color, opacity}}>{value}</span>;
                                                }}
                                            />
                                            <Line
                                                type="monotone"
                                                dataKey="cumulativeHistoricalValueEur"
                                                stroke="#2563eb"
                                                name="Portfolio Value (EUR)"
                                                yAxisId="left"
                                                strokeDasharray="5 5"
                                                hide={!visibleLines.portfolioEUR || currencyPreference === 'USD'}
                                                dot={shouldShowDots()}
                                            />
                                            <Line
                                                type="monotone"
                                                dataKey="cumulativeHistoricalValueUsd"
                                                stroke="#3b82f6"
                                                name="Portfolio Value (USD)"
                                                yAxisId="left"
                                                strokeDasharray="5 5"
                                                hide={!visibleLines.portfolioUSD || currencyPreference === 'EUR'}
                                                dot={shouldShowDots()}
                                            />
                                            <Line
                                                type="stepAfter"
                                                dataKey="cumulativeDepositValueEur"
                                                stroke="#64748b"
                                                name="Deposit Value (EUR)"
                                                yAxisId="left"
                                                hide={!visibleLines.portfolioEUR || currencyPreference === 'USD'}
                                                dot={shouldShowDots()}
                                            />
                                            <Line
                                                type="stepAfter"
                                                dataKey="cumulativeDepositValueUsd"
                                                stroke="#94a3b8"
                                                name="Deposit Value (USD)"
                                                yAxisId="left"
                                                hide={!visibleLines.portfolioUSD || currencyPreference === 'EUR'}
                                                dot={shouldShowDots()}
                                            />
                                            <Line
                                                type="stepAfter"
                                                dataKey="cumulativeSats"
                                                stroke="#059669"
                                                name="Cumulative ETH"
                                                yAxisId="right"
                                                hide={!visibleLines.sats}
                                            />
                                            {startDomain && endDomain && (
                                                <ReferenceArea
                                                    yAxisId="left"
                                                    x1={startDomain}
                                                    x2={endDomain}
                                                    fillOpacity={0.2}
                                                    fill="#8884d8"
                                                />
                                            )}
                                        </LineChart>
                                    </ResponsiveContainer>
                                    {zoomDomain && (
                                        <div className="flex justify-end mt-2">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                onClick={() => {
                                                    setZoomDomain(null);
                                                }}
                                            >
                                                Reset Zoom
                                            </Button>
                                        </div>
                                    )}

                                </div>
                            </CardContent>
                        </Card>

                        <Card>
                            <CardHeader>
                                <CardTitle>Year-over-Year Analysis</CardTitle>
                            </CardHeader>
                            <CardContent>
                                <div className="overflow-x-auto">
                                    <table className="w-full border-collapse text-sm">
                                        <thead>
                                        <tr className="border-b">
                                            <th className="text-left p-4">
                                                <Button variant="ghost" onClick={() => handleSort('year')}>
                                                    Year <ArrowUpDown className="w-4 h-4 ml-1"/>
                                                </Button>
                                            </th>
                                            <th className="text-left p-4">Total Value (EUR/USD)</th>
                                            <th className="text-left p-4">Deposits (EUR/USD)</th>
                                            <th className="text-left p-4">Profit %</th>
                                        </tr>
                                        </thead>
                                        <tbody>
                                        {yearlyData.map((year) => (
                                            <tr key={year.year} className="border-b hover:bg-gray-50">
                                                <td className="p-4">{year.year}</td>
                                                <td className="p-4">
                                                    {currencyPreference !== 'USD' && (
                                                        <>€{year.totalValue.toLocaleString(undefined, {maximumFractionDigits: 2})}</>
                                                    )}
                                                    {currencyPreference === 'BOTH' && <br/>}
                                                    {currencyPreference !== 'EUR' && (
                                                        <>${year.totalValueUsd.toLocaleString(undefined, {maximumFractionDigits: 2})}</>
                                                    )}
                                            </td>
                                            <td className="p-4">
                                                {currencyPreference !== 'USD' && (
                                                    <>€{year.deposits.toLocaleString(undefined, {maximumFractionDigits: 2})}
                                                    </>
                                                )}
                                                {currencyPreference === 'BOTH' && <br/>}
                                                {currencyPreference !== 'EUR' && (
                                                    <>${year.depositsUsd.toLocaleString(undefined, {maximumFractionDigits: 2})}
                                                    </>
                                                )}
                                        <br/>
                                        </td>
                                        <td className="p-4">
                                            {currencyPreference !== 'USD' && (
                                                <>{year.profitEur}% (EUR)
                                                </>
                                            )}
                                            {currencyPreference === 'BOTH' && <br/>}
                                            {currencyPreference !== 'EUR' && (
                                                <>{year.profitUsd}% (USD)
                                                </>
                                            )}

                                            <br/>

                                        </td>
                                    </tr>
                                    ))}
                                </tbody>
                            </table>
                    </div>
                </CardContent>
            </Card>

            {/* Transaction History */}
            <Card>
                            <CardHeader>
                                <CardTitle>Transaction History</CardTitle>
                                <div className="flex items-center gap-4">
                                    <Select value={filterYear} onValueChange={setFilterYear}>
                                        <SelectTrigger className="w-32">
                                            <SelectValue placeholder="Filter by year"/>
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Years</SelectItem>
                                            {[...new Set(transactions.map(tx => tx.timestamp.getFullYear()))].sort().map(year => (
                                                <SelectItem key={year} value={year.toString()}>{year}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </CardHeader>
                            <CardContent>
                                <div className="overflow-x-auto">
                                    <table className="w-full border-collapse text-sm">
                                        <thead>
                                        <tr className="border-b">
                                            <th className="text-left p-4">
                                                <Button variant="ghost" onClick={() => handleSort('timestamp')}>
                                                    Date <ArrowUpDown className="w-4 h-4 ml-1"/>
                                                </Button>
                                            </th>
                                            <th className="text-left p-4">Transaction Hash</th>
                                            <th className="text-left p-4">Amount (ETH)</th>
                                            <th className="text-left p-4">Value at Transaction (EUR / USD)</th>
                                            <th className="text-left p-4">Current Value (EUR / USD)</th>
                                        </tr>
                                        </thead>
                                        <tbody>
                                        {getSortedTransactions().map((tx) => (
                                            <tr key={tx.txid} className="border-b hover:bg-gray-50">
                                                <td className="p-4">{tx.timestamp.toLocaleDateString()}</td>
                                                <td className="p-4 font-mono text-xs">
                                                    <a
                                                        href={`https://eth.blockscout.com/tx/${tx.txid}`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="text-blue-600 hover:underline break-all"
                                                    >
                                                        {tx.txid}
                                                    </a>
                                                </td>
                                                <td className="p-4">{formatEth(tx.amount)}</td>
                                                <td className="p-4">
                                                    {currencyPreference !== 'USD' && (
                                                        <>€{tx.valueEur.toLocaleString(undefined, {maximumFractionDigits: 2})}

                                                        </>
                                                    )}
                                                    {currencyPreference === 'BOTH' && <br/>}
                                                    {currencyPreference !== 'EUR' && (
                                                        <>${tx.valueUsd.toLocaleString(undefined, {maximumFractionDigits: 2})}
                                                        </>
                                                    )}
                                                </td>
                                                <td className="p-4">
                                                    {currencyPreference !== 'USD' && (
                                                        <>€{tx.currentValueEur.toLocaleString(undefined, {maximumFractionDigits: 2})}
                                                        </>
                                                    )}
                                                    {currencyPreference === 'BOTH' && <br/>}
                                                    {currencyPreference !== 'EUR' && (
                                                        <>${tx.currentValueUsd.toLocaleString(undefined, {maximumFractionDigits: 2})}
                                                        </>
                                                    )}

                                                </td>
                                            </tr>
                                        ))}
                                        </tbody>
                                    </table>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
};
export default CryptoTracker;
