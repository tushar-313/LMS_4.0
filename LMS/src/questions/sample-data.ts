/**
 * Sample Question Bank for LMS 4.0
 *
 * Adheres strictly to the official CSV format:
 * Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
 */

export const SAMPLE_QUESTIONS_CSV = `Name,Domain,Difficulty,Question,Option1,Option2,Option3,Option4,Correct Answer,Explanation
Q1,Web Dev,Easy,"What hook in React is used for managing component local state?",useState,useEffect,useContext,useReducer,useState,"useState is the primary React hook for local state."
Q2,Web Dev,Medium,"Which CSS layout model provides two-dimensional grid-based layout?",Flexbox,Grid,Table,Float,Grid,"CSS Grid is specifically designed for 2D layouts."
Q3,CP/DSA,Easy,"What is the average time complexity of searching in a balanced Binary Search Tree?",O(1),O(log n),O(n),O(n log n),O(log n),"A balanced BST partitions elements in half at each step."
Q4,CP/DSA,Medium,"Which algorithm is best suited for finding the shortest path in a graph with non-negative edge weights?",Bellman-Ford,Dijkstra,Floyd-Warshall,Kruskal,Dijkstra,"Dijkstra's algorithm efficiently computes shortest paths with non-negative weights."
Q5,AI/ML,Easy,"What activation function outputs values in the range (0, 1)?",ReLU,Sigmoid,Tanh,Softplus,Sigmoid,"Sigmoid maps any real-valued number into the range 0 to 1."
Q6,AI/ML,Medium,"What technique randomly drops units during neural network training to prevent overfitting?",Batch Normalization,Dropout,Weight Decay,Gradient Clipping,Dropout,"Dropout randomly deactivates neurons during forward and backward passes."
Q7,Web3,Easy,"What is the native cryptocurrency used on the Ethereum network?",Bitcoin,Ether,Solana,Cardano,Ether,"Ether (ETH) is the native utility token of Ethereum."
Q8,Web3,Medium,"What consensus mechanism did Ethereum switch to during 'The Merge'?",Proof of Work,Proof of Stake,Proof of History,Proof of Authority,Proof of Stake,"Ethereum transitioned from PoW to PoS in September 2022."
Q9,Tech Trivia,Easy,"Who is credited with creating the Linux operating system kernel?",Steve Jobs,Linus Torvalds,Bill Gates,Richard Stallman,Linus Torvalds,"Linus Torvalds created Linux in 1991."
Q10,Tech Trivia,Medium,"In what year was the first version of the Git version control system released?",2000,2005,2008,2010,2005,"Git was released in 2005 by Linus Torvalds."
Q11,Web Dev,Hard,"Which HTTP header is used to prevent MIME-type sniffing attacks?",X-Frame-Options,X-Content-Type-Options,Content-Security-Policy,Strict-Transport-Security,X-Content-Type-Options,"X-Content-Type-Options: nosniff prevents browsers from MIME-sniffing."
Q12,CP/DSA,Hard,"What data structure is used in Tarjan's algorithm for finding Strongly Connected Components?",Queue,Disjoint Set,Stack,Min-Heap,Stack,"Tarjan's SCC algorithm uses a recursion stack to track SCC components."
Q13,AI/ML,Hard,"Which attention mechanism architecture forms the foundation of modern Large Language Models?",CNN,RNN,Transformer,Autoencoder,Transformer,"The Transformer architecture introduced in 2017 powers modern LLMs."
Q14,Web3,Hard,"In Ethereum EVM, what opcode is used to execute a contract call while preserving the msg.sender and msg.value context?",CALL,STATICCALL,DELEGATECALL,CREATE2,DELEGATECALL,"DELEGATECALL executes code in the context of the caller."
Q15,Tech Trivia,Hard,"What was the codename of the original Android 1.5 release?",Cupcake,Donut,Eclair,Froyo,Cupcake,"Android 1.5 was codenamed Cupcake, starting the dessert naming theme."
`
