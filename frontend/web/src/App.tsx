import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface WhaleData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified?: boolean;
  decryptedValue?: number;
  rank?: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [whales, setWhales] = useState<WhaleData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingWhale, setCreatingWhale] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending" as const, 
    message: "" 
  });
  const [newWhaleData, setNewWhaleData] = useState({ name: "", asset: "", activity: "" });
  const [selectedWhale, setSelectedWhale] = useState<WhaleData | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [showAnnouncement, setShowAnnouncement] = useState(true);
  const [showRanking, setShowRanking] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting} = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [announcements, setAnnouncements] = useState([
    { id: 1, title: "System Update", content: "FHE network upgraded to v2.1", time: "2 hours ago" },
    { id: 2, title: "Maintenance", content: "Scheduled maintenance on Dec 25", time: "1 day ago" },
    { id: 3, title: "New Feature", content: "Anonymous ranking system live", time: "3 days ago" }
  ]);

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized || fhevmInitializing) return;
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('FHEVM init failed:', error);
        setTransactionStatus({ visible: true, status: "error", message: "FHEVM initialization failed" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };
    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };
    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        console.warn('No contract available');
        setWhales([]);
        return;
      }
      const businessIds = await contract.getAllBusinessIds();
      const whalesList: WhaleData[] = [];
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          whalesList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      const rankedWhales = whalesList.map((whale, index) => ({
        ...whale,
        rank: whale.isVerified ? (whale.decryptedValue || 0) > 1000 ? 1 : (whale.decryptedValue || 0) > 500 ? 2 : 3 : 0
      })).sort((a, b) => (b.rank || 0) - (a.rank || 0));
      setWhales(rankedWhales);
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setWhales([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Please connect your wallet" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM initializing..." });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setShowCreateModal(true);
  };

  const createWhale = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    setCreatingWhale(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating whale with FHE..." });
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("No contract");
      const assetValue = parseInt(newWhaleData.asset) || 0;
      const businessId = `whale-${Date.now()}`;
      const encryptedResult = await encrypt(contractAddress, address, assetValue);
      const tx = await contract.createBusinessData(
        businessId,
        newWhaleData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        parseInt(newWhaleData.activity) || 0,
        0,
        "Whale Network Member"
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      setTransactionStatus({ visible: true, status: "success", message: "Whale created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      await loadData();
      setShowCreateModal(false);
      setNewWhaleData({ name: "", asset: "", activity: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Submission failed: " + (e.message || "Error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingWhale(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet to decrypt" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    if (!isInitialized) {
      setTransactionStatus({ visible: true, status: "error", message: "FHEVM not initialized" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        setTransactionStatus({ visible: true, status: "success", message: "Already verified" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        return storedValue;
      }
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying..." });
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      await loadData();
      setTransactionStatus({ visible: true, status: "success", message: "Decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      return Number(clearValue);
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ visible: true, status: "success", message: "Already verified" });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        await loadData();
        return null;
      }
      setTransactionStatus({ visible: true, status: "error", message: "Decryption failed" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const handleCheckAvailable = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      const available = await contract.isAvailable();
      if (available) {
        setTransactionStatus({ visible: true, status: "success", message: "FHE System Available" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const filteredWhales = whales.filter(whale =>
    whale.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    whale.description.toLowerCase().includes(searchQuery.toLowerCase()) ||
    whale.creator.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const totalPages = Math.ceil(filteredWhales.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedWhales = filteredWhales.slice(startIndex, startIndex + itemsPerPage);

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading Whale Network...</p>
    </div>
  );

  return (
    <div className="app-container">
      <div className="metal-frame top"></div>
      <div className="metal-frame left"></div>
      <div className="metal-frame right"></div>
      <div className="metal-frame bottom"></div>
      
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">🐋</div>
          <h1>WhaleNet FHE</h1>
          <div className="logo-sub">Confidential Social Network</div>
        </div>
        
        <div className="header-actions">
          <div className="search-bar">
            <input 
              type="text" 
              placeholder="Search whales..." 
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <div className="search-icon">🔍</div>
          </div>
          <button onClick={handleCheckAvailable} className="check-btn">Check FHE</button>
          <button onClick={handleCreateClick} className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}>
            + Add Whale
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-grid">
        <div className="sidebar-left">
          {showAnnouncement && (
            <div className="panel metal-panel announcement-panel">
              <div className="panel-header">
                <h3>System Announcements</h3>
                <button onClick={() => setShowAnnouncement(false)} className="close-btn">×</button>
              </div>
              <div className="announcement-list">
                {announcements.map(ann => (
                  <div key={ann.id} className="announcement-item">
                    <div className="announcement-title">{ann.title}</div>
                    <div className="announcement-content">{ann.content}</div>
                    <div className="announcement-time">{ann.time}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          <div className="panel metal-panel stats-panel">
            <h3>Network Stats</h3>
            <div className="stats-grid">
              <div className="stat-item">
                <div className="stat-value">{whales.length}</div>
                <div className="stat-label">Total Whales</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">{whales.filter(w => w.isVerified).length}</div>
                <div className="stat-label">Verified</div>
              </div>
              <div className="stat-item">
                <div className="stat-value">
                  {whales.reduce((sum, w) => sum + (w.publicValue1 || 0), 0)}
                </div>
                <div className="stat-label">Activity</div>
              </div>
            </div>
          </div>
        </div>
        
        <div className="content-main">
          <div className="panel metal-panel feed-panel">
            <div className="panel-header">
              <h2>Whale Feed</h2>
              <div className="feed-controls">
                <button onClick={loadData} className="refresh-btn" disabled={isRefreshing}>
                  {isRefreshing ? "Refreshing..." : "🔄"}
                </button>
              </div>
            </div>
            
            {!isConnected && (
              <div className="view-only-notice">
                <div className="notice-icon">🔐</div>
                <div className="notice-content">
                  <h4>Connect Wallet</h4>
                  <p>Connect wallet to access FHE features and decrypt whale data</p>
                </div>
              </div>
            )}
            
            <div className="feed-list">
              {paginatedWhales.length === 0 ? (
                <div className="no-items">
                  <p>No whales found. Add the first whale!</p>
                  <button onClick={handleCreateClick} className="create-btn">Add Whale</button>
                </div>
              ) : paginatedWhales.map((whale) => (
                <div 
                  className={`feed-item ${selectedWhale?.id === whale.id ? "selected" : ""} ${whale.isVerified ? "verified" : ""}`} 
                  key={whale.id}
                  onClick={() => setSelectedWhale(whale)}
                >
                  <div className="feed-item-header">
                    <div className="whale-name">{whale.name}</div>
                    {whale.rank && whale.rank > 0 && (
                      <div className="rank-badge">Rank #{whale.rank}</div>
                    )}
                    {whale.isVerified && (
                      <div className="verified-badge">✅ Verified</div>
                    )}
                  </div>
                  <div className="feed-item-content">{whale.description}</div>
                  <div className="feed-item-meta">
                    <span>Activity: {whale.publicValue1}</span>
                    <span>Joined: {new Date(whale.timestamp * 1000).toLocaleDateString()}</span>
                  </div>
                  <div className="feed-item-actions">
                    {!isConnected ? (
                      <button className="decrypt-btn disabled">Connect to Decrypt</button>
                    ) : whale.isVerified ? (
                      <button className="decrypt-btn verified">Value: {whale.decryptedValue}</button>
                    ) : (
                      <button 
                        className="decrypt-btn"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const result = await handleDecryptClick(whale.id);
                          if (result !== null) {
                            whale.decryptedValue = result;
                          }
                        }}
                      >
                        🔓 Decrypt Assets
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            
            {totalPages > 1 && (
              <div className="pagination">
                <button 
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  Previous
                </button>
                <span>Page {currentPage} of {totalPages}</span>
                <button 
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
        
        <div className="sidebar-right">
          {showRanking && (
            <div className="panel metal-panel ranking-panel">
              <div className="panel-header">
                <h3>Whale Ranking</h3>
                <button onClick={() => setShowRanking(false)} className="close-btn">×</button>
              </div>
              <div className="ranking-list">
                {whales.filter(w => w.isVerified).slice(0, 5).map((whale, index) => (
                  <div className="ranking-item" key={whale.id}>
                    <div className="rank-number">#{index + 1}</div>
                    <div className="rank-info">
                      <div className="rank-name">{whale.name}</div>
                      <div className="rank-value">Assets: {whale.decryptedValue}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          
          <div className="panel metal-panel fhe-panel">
            <h3>FHE Process</h3>
            <div className="fhe-steps">
              <div className="fhe-step">
                <div className="step-number">1</div>
                <div className="step-desc">Encrypt Asset Data</div>
              </div>
              <div className="step-arrow">→</div>
              <div className="fhe-step">
                <div className="step-number">2</div>
                <div className="step-desc">Store On-chain</div>
              </div>
              <div className="step-arrow">→</div>
              <div className="fhe-step">
                <div className="step-number">3</div>
                <div className="step-desc">Decrypt & Verify</div>
              </div>
            </div>
            <div className="fhe-status">
              FHE Status: {isInitialized ? "✅ Active" : "⚠️ Connect Wallet"}
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h2>Add New Whale</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <strong>FHE Asset Encryption</strong>
                <p>Asset value encrypted with Zama FHE (Integer only)</p>
              </div>
              
              <div className="form-group">
                <label>Whale Name *</label>
                <input 
                  type="text" 
                  value={newWhaleData.name} 
                  onChange={(e) => setNewWhaleData({...newWhaleData, name: e.target.value})} 
                  placeholder="Enter name..." 
                />
              </div>
              
              <div className="form-group">
                <label>Asset Value (Integer) *</label>
                <input 
                  type="number" 
                  value={newWhaleData.asset} 
                  onChange={(e) => setNewWhaleData({...newWhaleData, asset: e.target.value})} 
                  placeholder="Enter asset value..." 
                  min="0"
                />
                <div className="data-type-label">FHE Encrypted</div>
              </div>
              
              <div className="form-group">
                <label>Activity Level (1-100) *</label>
                <input 
                  type="number" 
                  min="1" 
                  max="100" 
                  value={newWhaleData.activity} 
                  onChange={(e) => setNewWhaleData({...newWhaleData, activity: e.target.value})} 
                  placeholder="Enter activity..." 
                />
                <div className="data-type-label">Public Data</div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createWhale} 
                disabled={creatingWhale || isEncrypting || !newWhaleData.name || !newWhaleData.asset || !newWhaleData.activity} 
                className="submit-btn"
              >
                {creatingWhale || isEncrypting ? "Encrypting..." : "Add Whale"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedWhale && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h2>Whale Details</h2>
              <button onClick={() => setSelectedWhale(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="whale-info">
                <div className="info-row">
                  <span>Name:</span>
                  <strong>{selectedWhale.name}</strong>
                </div>
                <div className="info-row">
                  <span>Creator:</span>
                  <strong>{selectedWhale.creator.substring(0, 6)}...{selectedWhale.creator.substring(38)}</strong>
                </div>
                <div className="info-row">
                  <span>Joined:</span>
                  <strong>{new Date(selectedWhale.timestamp * 1000).toLocaleDateString()}</strong>
                </div>
                <div className="info-row">
                  <span>Activity:</span>
                  <strong>{selectedWhale.publicValue1}/100</strong>
                </div>
              </div>
              
              <div className="data-section">
                <h3>Asset Information</h3>
                <div className="data-row">
                  <div className="data-label">Encrypted Value:</div>
                  <div className="data-value">
                    {selectedWhale.isVerified ? 
                      `${selectedWhale.decryptedValue} (Verified)` : 
                      "🔒 FHE Encrypted"
                    }
                  </div>
                  {!isConnected ? (
                    <button className="decrypt-btn disabled">Connect Wallet</button>
                  ) : selectedWhale.isVerified ? (
                    <button className="decrypt-btn verified">✅ Verified</button>
                  ) : (
                    <button 
                      className="decrypt-btn"
                      onClick={async () => {
                        const result = await handleDecryptClick(selectedWhale.id);
                        if (result !== null) {
                          selectedWhale.decryptedValue = result;
                          setSelectedWhale({...selectedWhale});
                        }
                      }}
                    >
                      🔓 Decrypt
                    </button>
                  )}
                </div>
              </div>
              
              <div className="description-section">
                <h3>Description</h3>
                <p>{selectedWhale.description}</p>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setSelectedWhale(null)} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;