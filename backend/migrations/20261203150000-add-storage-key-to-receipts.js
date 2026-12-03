'use strict';

// Receipts move out of the database into object storage. A row with a storage_key has its file in the
// bucket; a row without one still has its bytes in `data` until the move script has handled it.
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('receipts', 'storage_key', {
      type: Sequelize.STRING(255),
      allowNull: true,
      unique: true,
      after: 'size_bytes',
    });
    await queryInterface.changeColumn('receipts', 'data', { type: Sequelize.BLOB('long'), allowNull: true });
  },

  async down(queryInterface, Sequelize) {
    // Going back needs the bytes in `data`. A receipt that exists only in the bucket would lose its key.
    const [[{ n }]] = await queryInterface.sequelize.query('SELECT COUNT(*) AS n FROM receipts WHERE data IS NULL');
    if (Number(n) > 0) {
      throw new Error(`${n} receipt(s) are stored only in the bucket. Undoing this migration would lose their storage keys.`);
    }
    await queryInterface.changeColumn('receipts', 'data', { type: Sequelize.BLOB('long'), allowNull: false });
    await queryInterface.removeColumn('receipts', 'storage_key');
  },
};
