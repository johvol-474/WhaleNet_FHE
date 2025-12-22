pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract WhaleNet_FHE is ZamaEthereumConfig {
    
    struct WhaleData {
        string whaleName;                    
        euint32 encryptedBalance;        
        uint256 publicValue1;          
        uint256 publicValue2;          
        string description;            
        address whaleAddress;               
        uint256 joinTimestamp;             
        uint32 decryptedBalance; 
        bool isVerified; 
    }
    

    mapping(string => WhaleData) public whaleData;
    
    string[] public whaleIds;
    
    event WhaleDataCreated(string indexed whaleId, address indexed whaleAddress);
    event DecryptionVerified(string indexed whaleId, uint32 decryptedBalance);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createWhaleData(
        string calldata whaleId,
        string calldata whaleName,
        externalEuint32 encryptedBalance,
        bytes calldata inputProof,
        uint256 publicValue1,
        uint256 publicValue2,
        string calldata description
    ) external {
        require(bytes(whaleData[whaleId].whaleName).length == 0, "Whale data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedBalance, inputProof)), "Invalid encrypted input");
        
        whaleData[whaleId] = WhaleData({
            whaleName: whaleName,
            encryptedBalance: FHE.fromExternal(encryptedBalance, inputProof),
            publicValue1: publicValue1,
            publicValue2: publicValue2,
            description: description,
            whaleAddress: msg.sender,
            joinTimestamp: block.timestamp,
            decryptedBalance: 0,
            isVerified: false
        });
        
        FHE.allowThis(whaleData[whaleId].encryptedBalance);
        
        FHE.makePubliclyDecryptable(whaleData[whaleId].encryptedBalance);
        
        whaleIds.push(whaleId);
        
        emit WhaleDataCreated(whaleId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata whaleId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(whaleData[whaleId].whaleName).length > 0, "Whale data does not exist");
        require(!whaleData[whaleId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(whaleData[whaleId].encryptedBalance);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        whaleData[whaleId].decryptedBalance = decodedValue;
        whaleData[whaleId].isVerified = true;
        
        emit DecryptionVerified(whaleId, decodedValue);
    }
    
    function getEncryptedBalance(string calldata whaleId) external view returns (euint32) {
        require(bytes(whaleData[whaleId].whaleName).length > 0, "Whale data does not exist");
        return whaleData[whaleId].encryptedBalance;
    }
    
    function getWhaleData(string calldata whaleId) external view returns (
        string memory whaleName,
        uint256 publicValue1,
        uint256 publicValue2,
        string memory description,
        address whaleAddress,
        uint256 joinTimestamp,
        bool isVerified,
        uint32 decryptedBalance
    ) {
        require(bytes(whaleData[whaleId].whaleName).length > 0, "Whale data does not exist");
        WhaleData storage data = whaleData[whaleId];
        
        return (
            data.whaleName,
            data.publicValue1,
            data.publicValue2,
            data.description,
            data.whaleAddress,
            data.joinTimestamp,
            data.isVerified,
            data.decryptedBalance
        );
    }
    
    function getAllWhaleIds() external view returns (string[] memory) {
        return whaleIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}